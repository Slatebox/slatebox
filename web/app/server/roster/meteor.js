/* eslint-disable no-underscore-dangle, no-console */
// Slatebox Classes, the Meteor side: the roster service (service.mjs) on the real collections, the
// readers (OneRoster REST and CSV, Clever Secure Sync, ClassLink Roster Server), the roster picture
// through the meter, the class-code and sign-in-card login handler, the Clever and ClassLink sign-in
// routes (/oauth/clever, /oauth/classlink), and the daily jobs (sync, rollover, the 30-day sweep)
// under a lease so one server runs them. Everything it calls is a plain module, unit-tested in
// scripts/roster-*.test.mjs.
import { hkdfSync } from 'node:crypto'
import { intoTeam, teamExists } from '../teams/store'
import { giveTeam } from '../migrations/token-teams-001.mjs'
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { WebApp } from 'meteor/webapp'
import CONSTANTS from '../../imports/api/common/constants'
import { slateWithoutServerFields } from '../../imports/api/common/presentation-private.mjs'
import { Messages, Organizations, Permissions, ProjectAccess, Projects, SlateApiTokens, SlateSnapshots, Slates } from '../../imports/api/common/models'
import { createTrustedUser } from '../common/accounts'
import { verificationMailAvailable } from '../instance/meteor'
import { audit } from '../audit/recorder.mjs'
import { loadMasterKey, open as openSecret, seal as sealSecret } from '../metering/vault.mjs'
import { createPublicFetch } from '../common/public-fetch.mjs'
import { cleanPhoto } from '../common/photo-clean.mjs'
import req from '../methods/ai/req'
import { runAIAction } from '../metering/context.mjs'
import { actionEstimateMicros } from '../metering/prices.mjs'
import { refusalDetails } from '../metering/refusal-pay.mjs'
import { problem } from '../actions/errors.mjs'
import { projectsCore } from '../projects/meteor'
import { membershipTurnedOff, membershipTurnedOn } from '../teams/store'
import { expireLeft, extendLeft } from '../projects/left-shares.mjs'
import { generateSlateShareId } from '../methods/slates'
import { slateSaveCore } from '../slate-save'
import { copyDocument } from '../actions/slate-copy.mjs'
import { classCopyMark, keepClassMark } from '../classroom/outside-search-meteor.js'
import { purgeTrashOf } from '../trash/meteor'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { holdPresentations } from '../methods/presentation-removal'
import { removePersonalData } from '../profile/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { forgetGrowthOf } from '../growth/meteor'
import { removeAccountRows } from '../methods/account-rows'
import { accountPartsLeft, finishLeftovers } from '../account-data/meteor'
import { membersChanged } from '../methods/business'
import { releaseUploadsOfSlates, uploadRemoval } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { takeLease } from '../sso/lease.mjs'
import { openState, sealState, bindingFor } from '../sso/oidc.mjs'
import { createTicketStore, mongoTicketStorage } from '../sso/tickets.mjs'
import { isInstanceAdmin } from '../permissions'
import { createRosterService } from './service.mjs'
import { addRemovalHooks } from '../removal-hooks.mjs'
import { keepPublishedDecks } from '../methods/published-deck-meteor'
import { namedAccess, ENDED } from '../sharing/named-access-meteor'
import { JOINING, JOINING_WORDS } from './same-after-all.mjs'
import { sharedLinks } from '../shared-links/meteor'
import { DELETING_WORDS, createStudentRemoval } from './student-removal.mjs'
import { markTouchedBy } from './student-marks-meteor'
import { readOneRosterZip } from './oneroster-csv.mjs'
import { createOneRosterClient } from './oneroster-client.mjs'
import { createCleverClient } from './clever.mjs'
import { createClassLinkProxy } from './classlink.mjs'
import { PHOTO_FEATURE, photoDraft, photoProblem, photoRequest } from './photo.mjs'
import { createClassLogin } from './class-login.mjs'
import { createAccountMaker } from './make-account.mjs'
import { createJoinLimiter } from './class-codes.mjs'
import { addressBucket } from '../metering/client-address.mjs'
import { createSchoolSignIn, SCHOOL_PROVIDERS, schoolProviders } from './school-signin.mjs'
import { cleverEnabled, isCleverEnabled, rosterVendorApps, setCleverEnabled } from './vendor-apps.mjs'
import { DAY_MS } from './model.mjs'

const db = () => MongoInternals.defaultRemoteCollectionDriver().mongo.db
const collection = (name) => db().collection(name)
const settings = () => Meteor.settings.roster || {}
// Clever is dormant unless settings.roster.clever.enabled is true (vendor-apps.mjs): no button, no route, no sync
setCleverEnabled(cleverEnabled(Meteor.settings))
const origin = () => String(Meteor.settings.public?.baseUrl || Meteor.absoluteUrl()).replace(/\/$/, '')
const master = loadMasterKey()
const derive = (info) => (master ? Buffer.from(hkdfSync('sha256', master.key, Buffer.from('slatebox-classes'), Buffer.from(info), 32)) : null)
// class codes and sign-in cards are kept only as HMACs under this key; without the server's key it is a fixed
// per-process key, so codes made then stop at a restart (a self-hosted server without SLATEBOX_KEY_ENCRYPTION_KEY)
const codeKey = derive('class-codes') || Buffer.from(Random.secret(43))
const stateKey = derive('school-state')?.toString('base64url') || null
const rosterFetch = createPublicFetch({ maxBytes: 16 * 1024 * 1024, timeoutMs: 30000 })
const log = (line) => console.log(`roster: ${line}`)

const stores = {
  collection,
  users: Meteor.users.rawCollection(),
  organizations: Organizations.rawCollection(),
  permissions: Permissions.rawCollection(),
  projects: Projects.rawCollection(),
  projectAccess: ProjectAccess.rawCollection(),
  slates: Slates.rawCollection(),
  get connections() { return collection('rosterConnections') },
  get identities() { return collection('rosterIdentities') },
  get classes() { return collection('rosterClasses') },
  get runs() { return collection('rosterRuns') },
  get slateTrash() { return collection('slateTrash') },
  get slateAccess() { return collection('slateAccess') },
  get slateLinkSecrets() { return collection('slateLinkSecrets') },
  get presentations() { return collection('slatePresentations') },
  // who saved each change of a slate (slate-save-core.mjs): a held slate its teacher made alone goes to their trash (held-slates.mjs)
  get slateEvents() { return collection('slateEvents') },
  // and who commented on it: a student's comment touches it too
  get comments() { return collection('comments') },
}

/** A roster person's account, made by the server under the _id its row holds (make-account.mjs). */
const createAccount = createAccountMaker({
  create: createTrustedUser,
  users: Meteor.users.rawCollection(),
  username: () => `class-${Random.id(12).toLowerCase()}`,
})

/** A roster-made student account deleted (the sweep, a district admin's delete): the steps users.delete takes (student-removal.mjs). */
const deleteAccount = createStudentRemoval({
  markTouchedBy,
  findUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, createdAt: 1, classroom: 1 } }),
  removeIntegrationsOfAccount,
  releaseUploadsOfSlates,
  removeSuggestionsOfSlates,
  deleteSlatesForGood,
  // (and those that say it was this account's slate: server/slate-versions/emptied.mjs placeOf)
  removeSnapshots: async (owner) => { await SlateSnapshots.removeAsync(owner); await SlateSnapshots.removeAsync({ ownerId: owner.userId }) },
  personGone: (userId) => projectsCore.personGone(userId),
  purgeTrashOf,
  removeMessages: (owner) => Messages.removeAsync(owner),
  removePersonalData,
  removeAccountRows,
  forgetGrowthOf,
  removeAttempts: (owner) => collection('learnAttempts').deleteMany(owner),
  // their certificates and badges (learn/certificates.mjs eraseLearner; read when called: learn loads after the roster)
  eraseCertificatesOf: async (userId) => (await import('../learn/meteor')).learn.certificates.eraseLearner(userId),
  removeUser: (userId) => Meteor.users.removeAsync({ _id: userId }),
  // a failure to queue them is thrown: the account stays, and the next try queues them
  removeUploadsOfAccount: (user) => uploadRemoval.accountRemoved({ userId: user._id, createdAt: user.createdAt }),
  // what a failed write left of it (account-data/leftovers.mjs): the account stays until the next run finishes it
  partsLeft: accountPartsLeft,
  // first of all: no sign-in any more, and every session ends (their sign-in tokens go)
  // through Meteor's own collection (as endSessions below), so every open page signed in as them is closed at once
  stopSignIn: (userId) => Meteor.users.updateAsync({ _id: userId }, { $set: { 'classroom.deletingAt': new Date(), 'services.resume.loginTokens': [] } }),
})

/** Copy forward (rosters.copyForward): one slate copied into the new term's class, as the teacher's, through the save core. What the server keeps on the source (whose it was held for) stays there. */
async function copySlate({ source, owner, projectId, orgId }) {
  const shareId = await generateSlateShareId()
  const id = Random.id()
  const row = { ...copyDocument(slateWithoutServerFields(source), { id, shareId, user: owner, now: Date.now(), placement: { projectId, orgId } }), ...(await classCopyMark({ slateId: source._id })) }
  await slateSaveCore.create({ row, actor: { kind: 'person', userId: owner._id }, source: 'copy', classChecked: true })
  return { slateId: id, shareId }
}

async function deleteProject(projectId) {
  const drive = await Projects.rawCollection().findOne({ _id: projectId }, { projection: { ownerId: 1 } })
  if (!drive) return
  // by the server, whoever owns it: a refusal or a failure stops the sweep's next steps for it (service.mjs sweep)
  await projectsCore.removeClassDrive(projectId)
}

/** The roster picture, read once by the agent (surface vision.roster, its model chosen in Admin › AI control), metered. */
async function readPhoto(principal, bytes) {
  let clean
  try {
    clean = await cleanPhoto(bytes, { who: principal.userId })
  } catch (error) {
    throw problem(error.status || 415, error.code || 'unsupported_photo', error.message)
  }
  try {
    return await runAIAction({ feature: PHOTO_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros(PHOTO_FEATURE), userId: principal.userId, allOrNothing: true }, async () => {
      const response = await req({ feature: PHOTO_FEATURE, ...photoRequest(clean.bytes, clean.type), userId: principal.userId })
      if (response?.abort) throw photoProblem(response)
      return photoDraft(response)
    })
  } catch (error) {
    if (error instanceof Meteor.Error && typeof error.error === 'string' && !Number.isInteger(error.status))
      throw problem(402, error.error, error.reason || 'The agent could not read this just now.', refusalDetails(error) ? { details: refusalDetails(error) } : undefined)
    throw error
  }
}

const readers = {
  csv: (bytes) => readOneRosterZip(bytes),
  oneroster: (connection, secret) => createOneRosterClient({ ...connection.credentials, clientSecret: secret, fetch: rosterFetch }),
  clever: (_connection, token) => {
    if (!isCleverEnabled()) throw problem(404, 'not_set_up', 'This roster source is not set up on this server.')
    return createCleverClient({ token, fetch: rosterFetch })
  },
  classlink: (connection) => ({
    async read() {
      const app = (await rosterVendorApps()).classlink
      const proxy = createClassLinkProxy({ apiKey: app?.clientSecret, fetch: rosterFetch, endpoints: { ...settings().classlink } })
      const server = await proxy.server(connection.applicationId)
      return createOneRosterClient({ ...server, fetch: rosterFetch }).read({})
    },
  }),
}

/** On a login token: its session came through the school's portal. */
const SCHOOL_SESSION = 'school'
/** A session from the school's portal: its token says so (via), so it can end without the person's others (endSchoolSessions). */
async function schoolSession(userId) {
  const stamped = { ...Accounts._generateStampedLoginToken(), via: SCHOOL_SESSION }
  await Accounts._insertLoginToken(userId, stamped)
  return { userId, stampedLoginToken: { token: stamped.token, when: stamped.when } }
}

export const rosters = createRosterService({
  stores,
  io: {
    teamExists: (orgId) => teamExists(orgId),
    intoTeam,
    newId: () => Random.id(),
    now: () => Date.now(),
    audit: (entry) => audit.record(entry),
    membersChanged: (orgId) => { membersChanged(orgId) },
    endNamedAccess: (userId, orgId, { until = null, studentsKeep = false } = {}) => namedAccess.membershipEnded(userId, orgId, ENDED.roster, { until, studentsKeep }),
    ownerLeft: (userId, orgId, { until = null } = {}) => namedAccess.ownerLeft(userId, orgId, ENDED.roster, { until }),
    membershipStarting: (userId, orgId, { byRoster = false } = {}) => namedAccess.membershipStarting(userId, orgId, { byRoster }),
    forgetLeft: (userId, orgId) => namedAccess.forgetLeft(userId, orgId),
    keepClassMark,
    // a class that ends: the rooms open on its slates end (rooms loads after the roster)
    endRoomsOn: async (slateIds) => (await import('../rooms/meteor')).endRoomsOn(slateIds),
    // ...and so do the shared links of those that go with it
    endLinksOn: (slateIds) => sharedLinks.endOn(slateIds),
    // ...and what was published from them (that side loads after the roster)
    endPublicOn: async (slates) => (await import('../sharing/close-for-all-meteor')).closeForAll(slates),
    // a page still open on one of their sessions says why it ended (sso/index.js endedSessions)
    sessionsEndWith: async (userId, text) => (await import('../sso')).rememberSessionsEnd(userId, text),
    async returned(userId, orgId) {
      await projectsCore.returnedToTeam(userId, orgId)
      await namedAccess.returned(userId, orgId)
    },
    async extendLeft(userId, orgIds, until) {
      await extendLeft(stores.projects, userId, orgIds, until, new Date())
      await namedAccess.extendLeft(userId, orgIds, until)
    },
    async expireLeft() {
      await expireLeft(stores.projects, new Date())
      await namedAccess.expireLeft()
    },
    keepPublished: keepPublishedDecks,
    // the shared links of the class slates of a teacher who left (held-slates.mjs closeLinks)
    endSharedLinks: (held) => sharedLinks.endHeld(held),
    // and the presentations of them they published, with their pictures
    holdPresentations,
    // their grants on the team's drives end. The drives they made stay theirs: a student who changes class or teacher, or
    // whom a teacher takes off a list, never loses their own work to the team's owner
    async leftTeam(userId, orgId, { until = null } = {}) {
      await projectsCore.personLeftTeam(userId, orgId, { keepDrives: true, keepUntil: until })
    },
    membershipTurnedOff,
    membershipTurnedOn,
    madeFirstTeam: (userId, orgId) => giveTeam(SlateApiTokens.rawCollection(), userId, orgId),
    askedAgain: (orgId) => projectsCore.teamAskedAgain(orgId),
    adminAskedAgain: (orgId) => projectsCore.adminAskedAgain(orgId),
    endSessions: (userId) => Meteor.users.updateAsync({ _id: userId }, { $set: { 'services.resume.loginTokens': [] } }),
    endSchoolSessions: (userId) => Meteor.users.updateAsync({ _id: userId }, { $pull: { 'services.resume.loginTokens': { via: SCHOOL_SESSION } } }),
    createAccount,
    adminClaim: CONSTANTS.claims.admin._id,
    // a district roster is connected by a verified school admin or this server's administrator (service.mjs schoolAdmin)
    isServerAdmin: (userId) => isInstanceAdmin(userId),
    // a bell notice for this server's administrators (admin-alerts.mjs), loaded when one is raised
    alertAdmins: async (input) => (await import('../metering/meteor')).alert(input),
    codeKey,
    seal: master ? (owner, text) => sealSecret({ master, owner, plaintext: text }) : null,
    open: master ? (owner, cipher) => openSecret({ master, owner, cipher }) : null,
    readers,
    readPhoto,
    deleteAccount,
    markSchoolWork: (userId) => collection('learnAttempts').updateMany({ userId }, { $set: { schoolStudent: true } }),
    removeAgain: (userId) => deleteAccount(userId, { again: true }),
    markTouchedBy,
    log,
    deleteProject,
    handOverProject: (projectId, to) => projectsCore.handOver(projectId, to),
    sendsMail: verificationMailAvailable,
    copySlate,
    origin,
  },
})

// A teacher's account ends, every way: on a list they made themselves, their row with their name goes (service.mjs teacherGone)
addRemovalHooks({ accountRemoved: (userId) => rosters.teacherGone(userId) })

// ---------- students joining: a class code (13 and over) or a sign-in card ----------

const joinLimiter = createJoinLimiter()
const addressOf = (invocation) => addressBucket(invocation?.connection?.clientAddress) || 'unknown'

Meteor.methods({
  /** What a class link shows: the class name, and the names still to claim (13 and over) or "use your card". */
  async 'classes.lookupCode'(code) {
    if (typeof code !== 'string' || code.length > 20) throw new Meteor.Error('not-found', 'That class code does not work.')
    const out = await joinLimiter.typed(addressOf(this), () => rosters.lookupCode(code)).catch((error) => { throw new Meteor.Error(error.code || 'not-found', error.message) })
    if (out.refused) throw new Meteor.Error('too-many', 'Too many tries. Wait a minute.')
    return out.value
  },
  /** The first name on a sign-in card: shown in the confirm before the card replaces whoever is signed in (ClassJoin). */
  async 'classes.lookupCard'(ask) {
    const { cardId, secret } = ask || {}
    if (typeof cardId !== 'string' || typeof secret !== 'string' || cardId.length > 64 || secret.length > 200) throw new Meteor.Error('not-found', 'That sign-in card does not work.')
    // Direct, NOT through joinLimiter.typed: a card's 192-bit secret is not guessed, so class-login.mjs signs a card in
    // without the limiter, and the name lookup does the same. Through the limiter, a school address that has used up its
    // wrong class-code tries would be refused BEFORE the lookup ran — locking signed-in students out of their own card.
    // caller: so a student's own card is known. cardName validates the secret and leaks a name only to its holder.
    return rosters.cardName({ cardId, secret, caller: this.userId || null }).catch((error) => { throw new Meteor.Error(error.code || 'not-found', error.message) })
  },
})

const tickets = createTicketStore({ storage: mongoTicketStorage(collection('rosterTickets')) })

const classLogin = createClassLogin({ rosters, joinLimiter, tickets, findAccount: (userId, fields) => Meteor.users.findOneAsync(userId, { fields }) })
Accounts.registerLoginHandler('slateboxClass', async function slateboxClass(options) {
  const ask = options?.slateboxClass
  if (!ask || typeof ask !== 'object') return undefined
  const out = await classLogin(ask, addressOf(this))
  return out?.refused ? { error: new Meteor.Error(out.refused.code, out.refused.message) } : out && ask.kind === 'ticket' ? schoolSession(out.userId) : out
})

// an archived student (left the class, a disconnected district) signs in no way at all
Accounts.validateLoginAttempt((attempt) => {
  if (attempt.user?.classroom?.student && attempt.user.classroom.archivedAt) throw new Meteor.Error(403, 'Your school has ended your Slatebox class account.')
  // a student whose account is being deleted (student-removal.mjs stopSignIn)
  if (attempt.user?.classroom?.deletingAt) throw new Meteor.Error(403, DELETING_WORDS)
  // two accounts of theirs are being put together (same-after-all.mjs)
  if (attempt.user?.classroom?.joining) throw new Meteor.Error(JOINING, JOINING_WORDS)
  // a roster's holder keeps classes for a teacher still to come: nobody signs in as it (service.mjs holderAccount)
  if (attempt.user?.rosterHolder) throw new Meteor.Error(403, 'This account is not for signing in.')
  return attempt.allowed
})

// nor is any sign-in token ever made for it, by any door (a school or single sign-on, a link, a reset, a session for an
// app): every one of them goes through Accounts._insertLoginToken
const isHolderAccount = async (userId) => typeof userId === 'string' && (userId.startsWith('rosterholder-') ||
  Boolean((await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { rosterHolder: 1 } }))?.rosterHolder))
const isBeingDeleted = async (userId) => typeof userId === 'string' &&
  Boolean((await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: { 'classroom.deletingAt': 1 } }))?.classroom?.deletingAt)
const areJoining = async (userId) => Boolean(typeof userId === 'string' && await Meteor.users.rawCollection().findOne({ _id: userId, 'classroom.joining': { $exists: true } }, { projection: { _id: 1 } }))
const insertLoginToken = Accounts._insertLoginToken.bind(Accounts)
Accounts._insertLoginToken = async (userId, stamped, query) => {
  if (await isHolderAccount(userId)) throw new Meteor.Error(403, 'This account is not for signing in.')
  if (await isBeingDeleted(userId)) throw new Meteor.Error(403, DELETING_WORDS)
  if (await areJoining(userId)) throw new Meteor.Error(JOINING, JOINING_WORDS)
  return insertLoginToken(userId, stamped, query)
}

// ---------- Clever and ClassLink sign-in ----------

export const schoolSignIn = createSchoolSignIn({
  apps: rosterVendorApps,
  fetch: rosterFetch,
  origin,
  endpoints: { clever: (({ enabled, ...rest }) => rest)(settings().clever || {}), classlink: settings().classlink || {} },
  clever: isCleverEnabled(),
  sealState: (data) => sealState(stateKey, data),
  openState: (text) => openState(stateKey, text),
  rosters,
  issueTicket: (userId, binding, verifier) => tickets.issue(userId, binding || bindingFor(verifier)),
})

const COOKIE = 'slatebox_school'
// the school link waiting for this browser's person to answer: only the server reads it, only at LINK_PATH
const LINK_COOKIE = 'slatebox_school_link'
const LINK_PATH = '/oauth/school-link'
const cookieOf = (req, name = COOKIE) => (String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${name}=`)) || '').slice(name.length + 1) || null
const linkCookie = (value) => `${LINK_COOKIE}=${value || ''}; Path=${LINK_PATH}; Max-Age=${value ? 600 : 0}; HttpOnly; Secure; SameSite=Lax`
function redirect(res, location, cookie, link) {
  const headers = { Location: location, 'Cache-Control': 'no-store' }
  if (cookie !== undefined) headers['Set-Cookie'] = cookie === null ? `${COOKIE}=; Path=/oauth; Max-Age=0; HttpOnly; Secure; SameSite=Lax` : `${COOKIE}=${cookie}; Path=/oauth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
  if (link) headers['Set-Cookie'] = [headers['Set-Cookie'], linkCookie(link)].filter(Boolean)
  res.writeHead(302, headers)
  res.end()
}

const handlers = WebApp.handlers || WebApp.connectHandlers
const offered = schoolProviders({ clever: isCleverEnabled() })
for (const provider of SCHOOL_PROVIDERS) {
  // a school sign-in switched off (Clever, dormant): its addresses are not found, set up or not
  if (!offered.includes(provider)) {
    handlers.use(`/oauth/${provider}`, (_req, res) => {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end('Not found')
    })
    continue
  }
  handlers.use(`/oauth/${provider}/start`, async (req, res) => {
    const params = new URL(req.url, 'http://x').searchParams
    try {
      if (!stateKey) throw Object.assign(new Error('School sign-in needs SLATEBOX_KEY_ENCRYPTION_KEY on this server.'), { code: 'not_set_up' })
      const verifier = params.get('verifier')
      const started = await schoolSignIn.start(provider, { binding: verifier ? bindingFor(verifier) : null, next: params.get('next') || '/classes' })
      return redirect(res, started.url, started.cookie)
    } catch (error) {
      return redirect(res, `/schools/sign-in?problem=${encodeURIComponent(error.code || 'failed')}&provider=${provider}`)
    }
  })
  handlers.use(`/oauth/${provider}`, async (req, res, next) => {
    if (new URL(req.url, 'http://x').pathname !== '/') return next()
    const query = Object.fromEntries(new URL(req.url, 'http://x').searchParams)
    try {
      const done = await schoolSignIn.callback(provider, { query, cookie: cookieOf(req) })
      // not linked yet, and started at the vendor: once more from here, so the link belongs to this browser
      if (done.restart) return redirect(res, `/oauth/${provider}/start`)
      // the page asks the person to sign in with their school address, then Classes links it; the link itself stays in the cookie
      if (done.link) return redirect(res, '/classes/signed-in#link=1', null, done.link)
      const fragment = new URLSearchParams({ ticket: done.ticket, next: done.next, ...(done.verifier && { verifier: done.verifier }) })
      return redirect(res, `/classes/signed-in#${fragment}`, null)
    } catch (error) {
      log(`${provider} sign-in refused: ${error.code || error.message}`)
      return redirect(res, `/schools/sign-in?problem=${encodeURIComponent(error.code || 'failed')}&provider=${provider}`, null)
    }
  })
}

/** The signed-in person a Classes page call is for; a guest is asked to sign in. */
async function signedIn(userId) {
  const user = userId && await Meteor.users.findOneAsync(userId, { fields: { isAnonymous: 1 } })
  if (!user || user.isAnonymous) throw new Meteor.Error('sign-in', 'Sign in first.')
  return { kind: 'person', userId: user._id }
}
const notDone = (error) => { throw new Meteor.Error(error.code || 'not-done', error.message) }

Meteor.methods({
  /** Whoever oversees a roster confirms the people a stopped sync would take out. The app's page only: a person decides, never an agent. */
  async 'rosters.confirmRemoval'(connectionId, key) {
    if (typeof connectionId !== 'string' || typeof key !== 'string') throw new Meteor.Error('invalid-request', 'Name a school connection.')
    return rosters.confirmRemoval(await signedIn(this.userId), connectionId, key).catch(notDone)
  },
  /** Whoever oversees a roster says whether students who came with other names, many at once, are the same ones. The app's page only. */
  async 'rosters.confirmRenamed'(connectionId, key, same) {
    if (typeof connectionId !== 'string' || typeof key !== 'string' || typeof same !== 'boolean') throw new Meteor.Error('invalid-request', 'Name a school connection.')
    return rosters.confirmRenamed(await signedIn(this.userId), connectionId, key, same).catch(notDone)
  },
  /** Whoever oversees a roster says whether a staff member whose school id came with another name is the same person. The app's page only. */
  async 'rosters.sameStaff'(connectionId, staffId, same) {
    if (typeof connectionId !== 'string' || typeof staffId !== 'string' || typeof same !== 'boolean') throw new Meteor.Error('invalid-request', 'Name a person.')
    return rosters.sameStaff(await signedIn(this.userId), connectionId, staffId, same).catch(notDone)
  },
  /** For this server's administrator: the districts Clever or ClassLink stopped listing many at once, waiting for them. */
  async 'rosters.missingDistricts'() {
    return rosters.missingDistricts(await signedIn(this.userId)).catch(notDone)
  },
  async 'rosters.confirmDistricts'(source, key) {
    if (typeof source !== 'string' || typeof key !== 'string') throw new Meteor.Error('invalid-request', 'Name the list.')
    return rosters.confirmDistricts(await signedIn(this.userId), source, key).catch(notDone)
  },
  /** For this server's administrator: teachers' own lists that wait, several at once over the ceiling. Counts only. */
  async 'rosters.heldOwnLists'() {
    return rosters.heldOwnLists(await signedIn(this.userId)).catch(notDone)
  },
  /** This server's administrator lets exactly the lists shown end. The app's page only: a person decides, never an agent. */
  async 'rosters.confirmOwnLists'(key) {
    if (typeof key !== 'string') throw new Meteor.Error('invalid-request', 'Name the list.')
    return rosters.confirmOwnLists(await signedIn(this.userId), key).catch(notDone)
  },
  /** Whoever may answer for a roster says the people and classes shown may be deleted, 30 days from now. */
  async 'rosters.confirmGone'(connectionId, key) {
    if (typeof connectionId !== 'string' || typeof key !== 'string') throw new Meteor.Error('invalid-request', 'Name a school connection.')
    return rosters.confirmGone(await signedIn(this.userId), connectionId, key).catch(notDone)
  },
  /** ... or that they went by mistake: they have their places, work and roles again. */
  async 'rosters.putBack'(connectionId, key) {
    if (typeof connectionId !== 'string' || typeof key !== 'string') throw new Meteor.Error('invalid-request', 'Name a school connection.')
    return rosters.putBack(await signedIn(this.userId), connectionId, key).catch(notDone)
  },
  /** For this server's administrator: rosters nobody oversees, where something waits for an answer. */
  async 'rosters.unattended'() {
    return rosters.unattendedRosters(await signedIn(this.userId)).catch(notDone)
  },
  /** A class's teacher says whether a student whose school id came with another name is the same student. The app's page only. */
  async 'classes.sameStudent'(classId, studentId, same) {
    if (typeof classId !== 'string' || typeof studentId !== 'string' || typeof same !== 'boolean') throw new Meteor.Error('invalid-request', 'Name a student.')
    return rosters.sameStudent(await signedIn(this.userId), classId, studentId, same).catch(notDone)
  },
  /** ... or that one said to be new is the same student after all: they get the account from before back. The app's page only. */
  async 'classes.sameAfterAll'(classId, studentId) {
    if (typeof classId !== 'string' || typeof studentId !== 'string') throw new Meteor.Error('invalid-request', 'Name a student.')
    return rosters.sameAfterAll(await signedIn(this.userId), classId, studentId).catch(notDone)
  },
  /** The same from whoever oversees the roster, of the names shown. The app's page only. */
  async 'rosters.sameAfterAll'(connectionId, key) {
    if (typeof connectionId !== 'string' || typeof key !== 'string') throw new Meteor.Error('invalid-request', 'Name a school connection.')
    return rosters.sameAfterAllOf(await signedIn(this.userId), connectionId, key).catch(notDone)
  },
  /** The person closes the line on the Classes page about a class that went to another teacher. */
  async 'classes.closeMoved'(classId) {
    if (typeof classId !== 'string') throw new Meteor.Error('invalid-request', 'Name a class.')
    return rosters.closeMoved(await signedIn(this.userId), classId).catch(notDone)
  },
  /** The school sign-in buttons this server offers (only the vendors set up in Admin › Integration apps). */
  async 'classes.signInOptions'() {
    return { providers: await schoolSignIn.available() }
  },
})

/** The signed-in person a page's request is from: the login token it sends in a header, never a cookie. */
async function personOf(req) {
  const token = req.headers['x-slatebox-login-token']
  if (typeof token !== 'string' || token.length < 20 || token.length > 200) return null
  const user = await Meteor.users.findOneAsync({ 'services.resume.loginTokens.hashedToken': Accounts._hashLoginToken(token) }, { fields: { _id: 1 } })
  return user?._id ?? null
}

/**
 * The school link waiting for this browser (LINK_COOKIE, ten minutes), for the person signed in to it:
 *   GET     { school } its name, for the question, or { school: null }
 *   POST    links it to their account, when that account holds the roster's school address (rosters.linkAccount)
 *   DELETE  forgets it (Not now)
 */
handlers.use(LINK_PATH, async (req, res, next) => {
  if (new URL(req.url, 'http://x').pathname !== '/') return next()
  const answer = (status, body, { done = false } = {}) => {
    res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...(done && { 'Set-Cookie': linkCookie(null) }) })
    res.end(JSON.stringify(body))
  }
  try {
    if (!['GET', 'POST', 'DELETE'].includes(req.method)) return answer(405, { error: 'Not allowed.' })
    const userId = await personOf(req)
    if (!userId) return answer(401, { error: 'Sign in first.' })
    if (req.method === 'DELETE') return answer(200, { school: null }, { done: true })
    const who = stateKey ? schoolSignIn.openLink(cookieOf(req, LINK_COOKIE)) : null
    if (req.method === 'GET') {
      const school = who && (await rosters.schoolOf(who))
      return answer(200, { school: school?.name || null, ...(school?.renamed && { renamed: true }) })
    }
    if (!who) return answer(410, { error: 'The school sign-in expired. Open Slatebox from your school portal again.' }, { done: true })
    const out = await rosters.linkAccount({ userId }, who)
    return answer(200, { linked: true, role: out.role }, { done: true })
  } catch (error) {
    const known = Number.isInteger(error?.status) && error.status < 500
    if (!known) log(`school link failed: ${error?.message || error}`)
    return answer(known ? error.status : 500, { error: known ? error.message : 'Your school could not be linked. Open Slatebox from your school portal again.' })
  }
})

// ---------- the daily jobs ----------

async function discoverVendorDistricts() {
  const apps = await rosterVendorApps()
  if (apps.clever?.clientId && apps.clever?.clientSecret) {
    // Clever lists a district-app token for every district that added Slatebox
    const res = await rosterFetch('https://clever.com/oauth/tokens?owner_type=district', { method: 'GET', headers: { accept: 'application/json', authorization: `Basic ${Buffer.from(`${apps.clever.clientId}:${apps.clever.clientSecret}`).toString('base64')}` } })
    if (res.ok) {
      const rows = (await res.json())?.data
      if (!Array.isArray(rows)) throw new Error('Clever gave no list of districts')
      const keep = []
      for (const row of rows) {
        const districtId = row?.owner?.id
        if (!districtId || !row.access_token) continue
        keep.push(districtId)
        await rosters.upsertVendorDistrict({ source: 'clever', districtId, name: row.owner?.name, token: row.access_token })
      }
      await rosters.vendorDropped({ source: 'clever', keep })
    } else log(`Clever district list answered ${res.status}`)
  }
  if (apps.classlink?.clientSecret) {
    const proxy = createClassLinkProxy({ apiKey: apps.classlink.clientSecret, fetch: rosterFetch, endpoints: { ...settings().classlink } })
    const districts = await proxy.districts()
    for (const d of districts) {
      const id = await rosters.upsertVendorDistrict({ source: 'classlink', districtId: d.districtId, name: d.name })
      await stores.connections.updateOne({ _id: id }, { $set: { applicationId: d.applicationId } })
    }
    await rosters.vendorDropped({ source: 'classlink', keep: districts.map((d) => d.districtId) })
  }
}

async function daily() {
  if (!(await takeLease(collection('rosterLeases'), 'roster-daily', { ttlMs: 50 * 60 * 1000 }))) return
  try {
    await discoverVendorDistricts().catch((error) => log(`vendor districts: ${error.message}`))
    for (const connection of await rosters.dueForSync({ every: DAY_MS })) {
      const out = await rosters.run(connection, { trigger: 'schedule' }).catch((error) => ({ ok: false, error: error.code || error.message }))
      log(`synced ${connection._id}: ${out.ok ? `${out.changes} changes` : out.error}`)
    }
    const swept = await rosters.sweep()
    if (swept.rolledOver || swept.deletedAccounts || swept.deletedClasses || swept.failed || swept.waiting) log(`sweep ${JSON.stringify(swept)}`)
    // and, for every way an account ends, what a failed write left of one that is gone (account-data/leftovers.mjs)
    const finished = await finishLeftovers().catch((error) => log(`account leftovers: ${error.message}`))
    if (finished) log(`finished what was left of ${finished} accounts`)
  } catch (error) {
    log(`daily job failed: ${error.message}`)
  }
}

Meteor.startup(async () => {
  try {
    await stores.identities.createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
    await stores.identities.createIndex({ userId: 1 })
    await stores.classes.createIndex({ connectionId: 1, externalId: 1 }, { unique: true })
    await stores.classes.createIndex({ codeHash: 1 }, { sparse: true })
    await stores.classes.createIndex({ teacherUserId: 1 })
    await stores.connections.createIndex({ source: 1, districtId: 1 })
    await stores.runs.createIndex({ connectionId: 1, startedAt: -1 })
    await collection('rosterTickets').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
    await Organizations.rawCollection().createIndex({ 'classroom.teacherId': 1 }, { sparse: true })
  } catch (error) {
    log(`indexes: ${error.message}`)
  }
  // hourly: each connection syncs once a day (dueForSync), off the hour a request would take
  singleton('roster.daily', 60 * 60 * 1000, () => daily())
})
