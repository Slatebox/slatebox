/* eslint-disable no-underscore-dangle, no-console */
// Slatebox Classes, the Meteor side: the roster service (service.mjs) on the real collections, the
// readers (OneRoster REST and CSV, Clever Secure Sync, ClassLink Roster Server), the roster picture
// through the meter, the class-code and sign-in-card login handler, the Clever and ClassLink sign-in
// routes (/oauth/clever, /oauth/classlink), and the daily jobs (sync, rollover, the 30-day sweep)
// under a lease so one server runs them. Everything it calls is a plain module, unit-tested in
// scripts/roster-*.test.mjs.
import { hkdfSync } from 'node:crypto'
import { Meteor } from 'meteor/meteor'
import { singleton } from '../singleton'
import { Accounts } from 'meteor/accounts-base'
import { MongoInternals } from 'meteor/mongo'
import { Random } from 'meteor/random'
import { WebApp } from 'meteor/webapp'
import CONSTANTS from '../../imports/api/common/constants'
import { Messages, Organizations, Permissions, ProjectAccess, Projects, SlateSnapshots, Slates } from '../../imports/api/common/models'
import { createTrustedUser } from '../common/accounts'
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
import { generateSlateShareId } from '../methods/slates'
import { slateSaveCore } from '../slate-save'
import { copyDocument } from '../actions/slate-copy.mjs'
import { purgeTrashOf } from '../trash/meteor'
import { deleteSlatesForGood } from '../deleted-slates/meteor'
import { removePersonalData } from '../profile/meteor'
import { removeIntegrationsOfAccount } from '../integrations/meteor'
import { forgetGrowthOf } from '../growth/meteor'
import { removeAccountRows } from '../methods/account-rows'
import { membersChanged } from '../methods/business'
import { releaseUploadsOfSlates, uploadRemoval } from '../upload-removal'
import { removeSuggestionsOfSlates } from '../agents/suggestions-removal'
import { takeLease } from '../sso/lease.mjs'
import { openState, sealState, bindingFor } from '../sso/oidc.mjs'
import { createTicketStore, mongoTicketStorage } from '../sso/tickets.mjs'
import { isInstanceAdmin } from '../permissions'
import { createRosterService } from './service.mjs'
import { createStudentRemoval } from './student-removal.mjs'
import { readOneRosterZip } from './oneroster-csv.mjs'
import { createOneRosterClient } from './oneroster-client.mjs'
import { createCleverClient } from './clever.mjs'
import { createClassLinkProxy } from './classlink.mjs'
import { PHOTO_FEATURE, photoDraft, photoProblem, photoRequest } from './photo.mjs'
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
}

/** A roster person's account, made by the server: no password, a student with no address at all. */
async function createAccount({ first, last, email, classroom }) {
  const options = { profile: { firstName: first || '', lastName: last || '' } }
  if (email) options.email = email
  else options.username = `class-${Random.id(12).toLowerCase()}`
  const userId = await createTrustedUser(options, {})
  await Meteor.users.rawCollection().updateOne({ _id: userId }, { $set: { createdByRoster: true, ...(classroom && { classroom }) } })
  return userId
}

/** A roster-made student account deleted (the sweep, a district admin's delete): the steps users.delete takes (student-removal.mjs). */
const deleteAccount = createStudentRemoval({
  findUser: (userId) => Meteor.users.findOneAsync(userId, { fields: { _id: 1, createdAt: 1, classroom: 1 } }),
  removeIntegrationsOfAccount,
  releaseUploadsOfSlates,
  removeSuggestionsOfSlates,
  deleteSlatesForGood,
  removeSnapshots: (owner) => SlateSnapshots.removeAsync(owner),
  personGone: (userId) => projectsCore.personGone(userId),
  purgeTrashOf,
  removeMessages: (owner) => Messages.removeAsync(owner),
  removePersonalData,
  removeAccountRows,
  forgetGrowthOf,
  removeAttempts: (owner) => collection('learnAttempts').deleteMany(owner),
  removeUser: (userId) => Meteor.users.removeAsync({ _id: userId }),
  // a failure to queue them is thrown: the account stays, and the next try queues them
  removeUploadsOfAccount: (user) => uploadRemoval.accountRemoved({ userId: user._id, createdAt: user.createdAt }),
})

/** Copy forward (rosters.copyForward): one slate copied into the new term's class, as the teacher's, through the save core. */
async function copySlate({ source, owner, projectId, orgId }) {
  const shareId = await generateSlateShareId()
  const id = Random.id()
  const row = copyDocument(source, { id, shareId, user: owner, now: Date.now(), placement: { projectId, orgId } })
  await slateSaveCore.create({ row, actor: { kind: 'person', userId: owner._id }, source: 'copy' })
  return { slateId: id, shareId }
}

async function deleteProject(projectId) {
  const drive = await Projects.rawCollection().findOne({ _id: projectId }, { projection: { ownerId: 1 } })
  if (!drive) return
  await projectsCore.remove({ kind: 'person', userId: drive.ownerId }, projectId).catch((error) => log(`could not delete class project ${projectId}: ${error.message}`))
}

/** The roster picture, read once by the agent (surface vision.roster, its model chosen in Admin › AI control), metered. */
async function readPhoto(principal, bytes) {
  let clean
  try {
    clean = await cleanPhoto(bytes)
  } catch (error) {
    throw problem(error.status || 415, error.code || 'unsupported_photo', error.message)
  }
  try {
    return await runAIAction({ feature: PHOTO_FEATURE, kind: 'ai', estimateMicros: actionEstimateMicros(PHOTO_FEATURE), userId: principal.userId }, async () => {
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

export const rosters = createRosterService({
  stores,
  io: {
    newId: () => Random.id(),
    now: () => Date.now(),
    audit: (entry) => audit.record(entry),
    membersChanged: (orgId) => { membersChanged(orgId) },
    endSessions: (userId) => Meteor.users.updateAsync({ _id: userId }, { $set: { 'services.resume.loginTokens': [] } }),
    createAccount,
    adminClaim: CONSTANTS.claims.admin._id,
    // a district roster is connected by a verified school admin or this server's administrator (service.mjs schoolAdmin)
    isServerAdmin: (userId) => isInstanceAdmin(userId),
    codeKey,
    seal: master ? (owner, text) => sealSecret({ master, owner, plaintext: text }) : null,
    open: master ? (owner, cipher) => openSecret({ master, owner, cipher }) : null,
    readers,
    readPhoto,
    deleteAccount,
    log,
    deleteProject,
    copySlate,
    origin,
  },
})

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
})

const tickets = createTicketStore({ storage: mongoTicketStorage(collection('rosterTickets')) })

Accounts.registerLoginHandler('slateboxClass', async function classLogin(options) {
  const ask = options?.slateboxClass
  if (!ask || typeof ask !== 'object') return undefined
  const address = addressOf(this)
  try {
    let userId
    if (ask.kind === 'card') userId = (await rosters.signInWithCard({ cardId: ask.cardId, secret: ask.secret })).userId
    else if (ask.kind === 'name') {
      const claim = () => rosters.claimSeat({ code: ask.code, secret: ask.secret || null, studentId: ask.studentId })
      // a typed code that matched nothing is a wrong one; a link's or card's 192-bit secret is not guessed, and "already joined" is no guess
      const out = ask.secret ? { value: await claim() } : await joinLimiter.typed(address, claim, (error) => error?.code === 'not_found')
      if (out.refused) return { error: new Meteor.Error(429, 'Too many tries. Wait a minute.') }
      userId = out.value.userId
    } else if (ask.kind === 'ticket') {
      userId = (await tickets.take(ask.ticket, ask.verifier))?.userId
      if (!userId) return { error: new Meteor.Error(403, 'The sign-in expired or was started in another browser. Open Slatebox from your school portal again.') }
    } else return undefined
    return { userId }
  } catch (error) {
    return { error: new Meteor.Error(403, error.message || 'That did not work. Ask your teacher.') }
  }
})

// an archived student (left the class, a disconnected district) signs in no way at all
Accounts.validateLoginAttempt((attempt) => {
  if (attempt.user?.classroom?.student && attempt.user.classroom.archivedAt) throw new Meteor.Error(403, 'Your school has ended your Slatebox class account.')
  return attempt.allowed
})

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
const cookieOf = (req) => (String(req.headers.cookie || '').split(/;\s*/).find((c) => c.startsWith(`${COOKIE}=`)) || '').slice(COOKIE.length + 1) || null
function redirect(res, location, cookie) {
  const headers = { Location: location, 'Cache-Control': 'no-store' }
  if (cookie !== undefined) headers['Set-Cookie'] = cookie === null ? `${COOKIE}=; Path=/oauth; Max-Age=0; HttpOnly; Secure; SameSite=Lax` : `${COOKIE}=${cookie}; Path=/oauth; Max-Age=600; HttpOnly; Secure; SameSite=Lax`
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
      // the school address already has an account: the page asks the person to sign in to it, then Classes links it
      if (done.link) return redirect(res, `/classes/signed-in#${new URLSearchParams({ link: done.link })}`, null)
      const fragment = new URLSearchParams({ ticket: done.ticket, next: done.next, ...(done.verifier && { verifier: done.verifier }) })
      return redirect(res, `/classes/signed-in#${fragment}`, null)
    } catch (error) {
      log(`${provider} sign-in refused: ${error.code || error.message}`)
      return redirect(res, `/schools/sign-in?problem=${encodeURIComponent(error.code || 'failed')}&provider=${provider}`, null)
    }
  })
}

Meteor.methods({
  /** The school sign-in buttons this server offers (only the vendors set up in Admin › Integration apps). */
  async 'classes.signInOptions'() {
    return { providers: await schoolSignIn.available() }
  },
  /**
   * Links the school a Clever or ClassLink launch proved (the sealed hand-off, ten minutes) to the
   * signed-in account, when that account holds the roster's school address (rosters.linkAccount).
   */
  async 'classes.linkSchool'(link) {
    if (!this.userId) throw new Meteor.Error('unauthorized', 'Sign in first.')
    const who = stateKey ? schoolSignIn.openLink(link) : null
    if (!who) throw new Meteor.Error('expired', 'The school sign-in expired. Open Slatebox from your school portal again.')
    try {
      const out = await rosters.linkAccount({ userId: this.userId }, who)
      try {
        await audit.record({ action: 'roster.linked', actor: { kind: 'person', userId: this.userId }, target: { type: 'connection', id: out.connectionId, name: 'School roster' }, details: { source: who.source } })
      } catch {
        // the log never stops a link
      }
      return { linked: true, role: out.role }
    } catch (error) {
      throw new Meteor.Error(error.code || 'link-failed', error.message || 'The school could not be linked.')
    }
  },
})

// ---------- the daily jobs ----------

async function discoverVendorDistricts() {
  const apps = await rosterVendorApps()
  if (apps.clever?.clientId && apps.clever?.clientSecret) {
    // Clever lists a district-app token for every district that added Slatebox
    const res = await rosterFetch('https://clever.com/oauth/tokens?owner_type=district', { method: 'GET', headers: { accept: 'application/json', authorization: `Basic ${Buffer.from(`${apps.clever.clientId}:${apps.clever.clientSecret}`).toString('base64')}` } })
    if (res.ok) {
      const rows = (await res.json())?.data || []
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
    if (swept.rolledOver || swept.deletedAccounts || swept.deletedClasses || swept.failed) log(`sweep ${JSON.stringify(swept)}`)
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
