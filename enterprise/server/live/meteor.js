// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The Meteor side of Slatebox Live: its collections (store.mjs: usage counters, listen tickets and
// session rows), the administrator's stored overrides (SystemSettings 'live', read at start and every
// minute, so a change in Admin reaches every server within a minute), the real dependencies of
// live.status, live.usage and live.open (status.mjs, open.mjs), and of the listen socket's sessions
// (session.mjs): the provider's socket or fetch through the endpoint rules, the meter and the
// activity log. Imported at start by index.mjs.
//
// What is kept: a ticket (hashed, 60 s, then gone) and one LiveSessions row per session (who, which
// slate, which provider and model, when, why it ended, minutes, cost). Audio is never stored, and
// neither is anything said: what is heard goes to the pipeline that builds the slate (pipeline.mjs),
// which keeps the call's ledger of paraphrases, the agent's notes and a receipt per saved window.
// The pipeline saves through the app's own registry as the session's live principal (slates.mjs),
// and folds with Slatebox's own call.build binding on the meter's plan route (planPaid: never a
// person's own key or Pro credits); on Cloud a fold's cost adds to the day's Live budget too.
// Privacy (team-settings.mjs, transcripts.mjs, retention.mjs, admin.mjs): the person's, the team's
// and the administrator's switches checked at every way in; a transcript only where the call's
// retention is above 0; a sweep every few hours that deletes a call's records once its team's
// retention passed; and the app's removal hooks (/server/removal-hooks.mjs) for deleted slates and
// accounts.
// Zoom (zoom/): the receiver of Zoom's webhooks (meeting.rtms_started and _stopped, app_deauthorized)
// with its streams, links and handled events (liveZoomStreams, liveZoomLinks, liveZoomEvents), the
// side panel's actions and the after-call import. The Zoom app (client id, secret, webhook secret
// token) is the connectors' Integration apps' (connectors() gives the running connector service);
// a stream's session is a server-fed CallSession built from the same dependencies as a browser's.
// This server stopping hands each Zoom stream it holds on (onTerminate).
import { Meteor } from 'meteor/meteor'
import { singleton } from '/server/singleton'
import { Accounts } from 'meteor/accounts-base'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import WebSocket from 'ws'
import { MeterTotals, Organizations, Slates, SystemSettings } from '/imports/api/common/models'
import { proHeld } from '/imports/api/pro/buy-rule.mjs'
import { aiControl, isAIControlAdmin } from '/server/ai-control/index.mjs'
import { LISTEN_PROTOCOLS } from '/server/ai-control/providers.mjs'
import { addRemovalHooks } from '/server/removal-hooks.mjs'
import { dayKey } from '/server/metering/policy.mjs'
import { resolveModel } from '/server/ai-control/resolve.mjs'
import { tokenLike } from '/server/actions/principal.mjs'
import { aiSettings } from '/server/methods/ai/ai-settings'
import { connectionFetch, guardedLookup } from '/server/methods/ai/endpoint-policy.mjs'
import { installedMeter, runAIAction } from '/server/metering/context.mjs'
import { canEditSlate, findSlate } from '/server/common/slate-access'
import { outsideApps } from '/server/classroom/outside-apps-meteor'
import { managesTeam } from '/server/common/team-person'
import { createAppRegistry } from '/server/actions/index.mjs'
import { deps as actionDeps, idempotency } from '/server/actions/mount'
import { sessionAuthorization } from '/server/exec/conversation.mjs'
import { presentationRights, resolvePresentationSlate } from '/server/methods/creative-slates'
import { keepSlateReadable } from '/server/link-protection/live-recheck-meteor'
import { suggestions as suggestionStore } from '/server/agents/suggestions-meteor.js'
import { presence } from '/server/presence/meteor'
import { SlateEvents } from '/server/slate-save.js'
import req from '/server/methods/ai/req'
import { promptText } from '/server/ai-control/prompts/index.mjs'
import { LIVE_FEATURES } from '../../live/requests.mjs'
import { CLOSING_WORDS, NOTICE_WORDS, OPTOUT_WORDS, STEER_WORDS, UPDATE_WORDS } from '../../common/live/words.mjs'
import { speakerLabel } from '../../common/live/protocol.mjs'
import { phraseIn } from '../../live/optout.mjs'
import { onVendorAccount } from '../vendor-accounts.mjs'
import { createLiveSlates } from './slates.mjs'
import { createLivePipeline } from './pipeline.mjs'
import { spendBudget } from './allowance.mjs'
import { liveConfig } from '../../live/config.mjs'
import { LIVE_COLLECTIONS, LIVE_SETTINGS_ID, createLiveStore } from './store.mjs'
import { createLiveStatus } from './status.mjs'
import { createLiveOpen, LISTEN_FEATURE, nameOf } from './open.mjs'
import { createListenTickets } from './tickets.mjs'
import { createListenMeter } from './listen-meter.mjs'
import { openStream } from './stt/index.mjs'
import { liveAudit } from './audit.mjs'
import { createLiveOptOut } from './optout-route.mjs'
import { proOnSale } from '/server/pro-billing.mjs'
import { meterSettings, seatPools } from '/server/metering/meteor.js'
import { workOn } from '/server/teams/working-on.mjs'
import { payerOf } from '/server/metering/paying-team-meteor.js'
import { paymentsOn } from '/server/cloud-lock-meteor.js'
import { mayManageBusiness } from '/server/business-billing.mjs'
import { growthStep } from '/server/growth/meteor.js'
import { liveStartKind } from '/imports/api/common/growth.mjs'
import { LISTENING_COLLECTION, listeningRow } from '../../live/listening.mjs'
import { createLivePersonSwitch, createLiveSwitches, createLiveTeamSettings, retentionOf } from './team-settings.mjs'
import { createTranscriptService, createTranscriptWriter } from './transcripts.mjs'
import { STRANDED_EVERY_MS, SWEEP_EVERY_MS, accountRemoved, finalizeStranded, forgetCall, purgeCalls, slatesRemoved, sweepRetention } from './retention.mjs'
import { createLiveAdmin } from './admin.mjs'
import { createLiveTracked, trackerIds } from './tracked.mjs'
import { GALLERY } from '../../common/gallery.mjs'
import { budgetState } from './allowance.mjs'
import { onTerminate } from '/server/shutdown.mjs'
import { createCallSession } from './session.mjs'
import { ZOOM_COLLECTIONS, createZoomEvents, createZoomLinks, createZoomStreams } from './zoom/streams.mjs'
import { createZoomReceiver } from './zoom/receiver.mjs'
import { createZoomPanel } from './zoom/panel.mjs'
import { createZoomImport, IMPORT_SOURCE } from './zoom/import.mjs'
import { createPendingPairs, createZoomCodes, createZoomSignIn, wrapChangePassword } from './zoom/sign-in.mjs'
import { LiveError } from './open.mjs'
import { confirmedEmails, zoomFor } from '../../live/config.mjs'
import { INSTALL_PATHS } from '../routes.mjs'
import { ssoSettings } from '/server/sso/policy.mjs'
import { onCredentialsRevoked } from '/server/sso/accounts.mjs'
import { teamSsoOnly } from '/server/sso/index.js'
import { withMembers } from '/server/teams/memberships.mjs'
import { namePart } from '/imports/api/common/person-name.mjs'

const collections = Object.fromEntries([...Object.values(LIVE_COLLECTIONS), ...Object.values(ZOOM_COLLECTIONS)].map((name) => [name, new Mongo.Collection(name)]))
export const liveStore = createLiveStore((name) => collections[name].rawCollection())

const REFRESH_MS = 60_000

// Signing in to Slatebox inside Zoom (zoom/sign-in.mjs): Accounts.callLoginMethod({ methodArguments:
// [{ zoomPanel: { appContext, code?, confirm? } }] }). Registered once this file loads (Live is on);
// answers "starting" until startLiveGating has built it. A code's pairing is kept, and logged, only in
// Accounts.onLogin below: after every validateLoginAttempt (the team's single sign-on rules among
// them) allowed the sign-in. Until then it waits on the connection (a failed attempt drops it).
let zoomSignIn = null
let zoomSignedIn = null
const pendingPairs = createPendingPairs()
Accounts.registerLoginHandler('zoomPanel', async function zoomPanelLogin(options) {
  if (!options || typeof options.zoomPanel !== 'object' || options.zoomPanel === null) return undefined
  const { appContext, code = null, confirm = false } = options.zoomPanel
  if (typeof appContext !== 'string' || (code !== null && typeof code !== 'string') || typeof confirm !== 'boolean') return { error: new Meteor.Error('invalid', 'Open Slatebox from the Apps panel in Zoom.') }
  if (!zoomSignIn) return { error: new Meteor.Error('starting', 'Listening to calls is starting. Try again in a moment.') }
  try {
    const { userId, pair } = await zoomSignIn.signIn({ appContext, code, confirm })
    if (pair) pendingPairs.hold(this?.connection, { userId, pair })
    return { userId }
  } catch (error) {
    if (error instanceof LiveError) return { error: new Meteor.Error(error.code, error.message, error.details ?? undefined) }
    throw error
  }
})
Accounts.onLogin(async (attempt) => {
  const waiting = pendingPairs.allowed(attempt)
  if (!waiting || !zoomSignIn) return
  try {
    if (await zoomSignIn.paired(waiting)) zoomSignedIn?.(waiting.userId)
  } catch { /* signed in; Zoom asks for a code again next time */ }
})
Accounts.onLoginFailure((attempt) => pendingPairs.refused(attempt))
const PERSON_FIELDS = { _id: 1, isAnonymous: 1, isDisabled: 1, emails: 1, orgId: 1, isOrgOwner: 1, teams: 1, pro: 1, profile: 1, liveListenOff: 1, 'classroom.student': 1, education: 1 }
const DAY_MS = 86400_000

// A team's owner, or a member holding the team's admin claim, in their current team (the one rule: managesTeam).
async function isTeamAdmin(userId, orgId) {
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })
  if (!user || !orgId || user.orgId !== orgId) return false
  return managesTeam(userId, orgId).catch(() => false)
}
const teamOf = async (orgId) => (orgId ? (await Organizations.findOneAsync({ _id: orgId }, { fields: { live: 1 } }))?.live ?? null : null)
const firstNameOfUser = (user) => {
  const p = user?.profile || {}
  const name = namePart(p.firstName) || namePart(p.name).split(' ')[0]
  return name.slice(0, 40) || null
}

// The registry the agent saves through: the app's own, with the starter's session rights on each
// slate (as recipes/meteor.js), so the agent can do no more on a slate than they could.
const registry = createAppRegistry({
  deps: { ...actionDeps, authorizeTokenForSlate: async (token, shareId, write = false) => sessionAuthorization(await resolvePresentationSlate(shareId, token.userId), token.userId, write) },
  idempotency,
  limiter: null, // a session's own limits bound it (one save a window, its minutes)
})

const liveSlates = createLiveSlates({
  registry,
  readSlate: (slateId) => Slates.findOneAsync({ _id: slateId }, { fields: { nodes: 1, revision: 1, shareId: 1, options: 1, creative: 1, boards: 1 } }),
  events: (slateId, since) => SlateEvents.rawCollection().find({ slateId, revision: { $gt: since ?? -1 } }, { sort: { revision: 1 }, limit: 2000, projection: { slateId: 1, revision: 1, actor: 1, properties: 1, moves: 1 } }).toArray(),
  paused: async (slateId) => (await suggestionStore.controlsOf(slateId)).paused,
  runOf: (tokenId, idempotencyKey) => actionDeps.operationRuns.findOneAsync({ tokenId, idempotencyKey }, { fields: { _id: 1 } }),
})

// A fold (and the recap and a typed instruction, the same part): call.build on Slatebox's own
// binding, one metered action on the plan route (planPaid). A refusal (the meter paused, no provider)
// is the caller's to skip; on Cloud its cost joins the day's budget.
const foldAgent = ({ cloud, io }) => (session) => ({
  userId: session.starterId,
  text: (id, values) => promptText(id, values),
  complete: (request) => workOn({ slateId: session.slateId }, () => runAIAction({ feature: LIVE_FEATURES.build, kind: 'ai', userId: session.starterId, countsAsDraft: false, planPaid: true }, async (action) => {
    const before = action?.spentMicros || 0
    const turn = await req(request)
    if (cloud && action) await spendBudget(io, { micros: (action.spentMicros || 0) - before }).catch(() => {})
    return turn
  })),
})

// The provider's socket: its key in a header, never the URL; its address looked up with the rules of
// the server's level (a name that resolves to a private address is refused where they say so).
function connectProvider(url, headers, { rules = null } = {}) {
  return new WebSocket(url, { headers, perMessageDeflate: false, maxPayload: 1024 * 1024, handshakeTimeout: 15000, ...(rules && { lookup: guardedLookup(rules) }) })
}

// Zoom's stream sockets: only to Zoom's own hosts (the address comes in a signed webhook, and is checked again here)
const ZOOM_HOST = /(^|\.)zoom\.us$/i
function connectZoom(url) {
  const host = new URL(url).hostname
  if (!ZOOM_HOST.test(host)) throw new Error('A Zoom stream is only opened to Zoom.')
  return new WebSocket(url, { perMessageDeflate: false, maxPayload: 1024 * 1024, handshakeTimeout: 15000 })
}

// Still signed in: an account with a login (signing out everywhere stops the agent within a minute).
async function signedIn(userId) {
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1, 'services.resume.loginTokens': 1 } })
  return Boolean(user && !user.isAnonymous && (user.services?.resume?.loginTokens || []).length)
}

/**
 * Starts Live's gating on this server. cloud: Slatebox Cloud by its key (context.via === 'cloud').
 * api: the enterprise host's (its audit). → { config(), refresh(), status, store, services (the actions'),
 * pipeline, sessionDeps (the listen socket's sessions'), openElsewhere }
 */
export async function startLiveGating({ settings, cloud, log = console, api = null, connectors = () => null }) {
  let current = liveConfig(settings)
  const said = new Set()
  async function refresh() {
    const stored = await SystemSettings.findOneAsync({ _id: LIVE_SETTINGS_ID })
    current = liveConfig(settings, stored)
    for (const problem of current.problems) {
      if (said.has(problem)) continue
      said.add(problem)
      log.warn?.('[live]', problem)
    }
    return current
  }
  await liveStore.ensureIndexes()
  await refresh().catch((error) => log.warn?.('[live] stored settings could not be read', error?.message))
  // per-pod: refreshes this server's own copy of the settings
  Meteor.setInterval(() => refresh().catch((error) => log.warn?.('[live] stored settings could not be read', error?.message)), REFRESH_MS)

  // slate: the one they would listen on, whose team's seat their hours come from first (metering/meteor.js seatPools)
  async function person(userId, slate = null) {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: PERSON_FIELDS })
    if (!user) return { user: null }
    // free Slatebox Pro for teachers and staff (entitlement.mjs) counts only while the meter's education plan is on
    if (user.education && (await meterSettings()).education?.on === false) delete user.education
    const org = user.orgId ? await Organizations.findOneAsync({ _id: user.orgId }, { fields: { _id: 1, business: 1, live: 1 } }) : null
    // the seats a team pays for are counted where the meter counts them
    const pools = await workOn(slate && { slateId: slate._id }, async () => {
      const paid = await payerOf(user)
      return seatPools(paid.account, paid)
    })
    return { user, org, pools }
  }
  const teamSwitches = createLiveSwitches({ teamOf, isTeamAdmin, config: () => current, appsRefusal: outsideApps.refusal })
  const status = createLiveStatus({
    switches: teamSwitches.switches,
    // Add Slatebox to Zoom: this server's own install address once its Zoom app is entered
    async ownInstallUrl() {
      const running = connectors()
      if (!running?.zoomInstall || !(await running.zoomInstall.configured())) return null
      return `${running.origin()}${INSTALL_PATHS.zoom}`
    },
    findSlate: (query) => findSlate(query),
    config: () => current,
    cloud,
    settings,
    io: liveStore.usageIo,
    person,
    async listenReady() {
      const resolved = resolveModel(aiControl.snapshot(), { surface: 'call.listen' })
      return Boolean(resolved.enabled && resolved.route && !resolved.route.error)
    },
    async canEdit(principal, shareId, ctx) {
      const authorize = ctx?.deps?.authorizeTokenForSlate
      if (typeof authorize !== 'function') return false
      const { authorized } = await authorize(tokenLike(principal), shareId, true)
      return Boolean(authorized)
    },
    // the upgrade notice's one action (Cloud): a team's owner or admin, another member, or Pro for oneself
    async gateOf({ user }) {
      if (!user) return null
      const admin = user.orgId ? await managesTeam(user._id, user.orgId).catch(() => false) : false
      // Pro is for sale here by the meter's own settings (Cloud's deploy metering.proRequiredFrom or the stored switch,
      // never the raw settings file, where free.proRequiredFrom is unset) and only where payments are taken: the same
      // answer as meter.summary's proAvailable, so a free member gets the pay sheet, not "Talk to us about Slatebox Pro"
      // (which is what someone whose Pro is paused gets: buy-rule.mjs proHeld).
      return { manager: mayManageBusiness({ user, admin }), onTeam: Boolean(user.orgId), proOnSale: paymentsOn() && proOnSale(await meterSettings()) && !proHeld(user.pro) }
    },
  })
  const tickets = createListenTickets({ store: liveStore.ticketStore })
  const open = createLiveOpen({
    config: () => current,
    cloud,
    settings,
    io: liveStore.usageIo,
    person,
    findSlate: (query) => findSlate(query),
    canEdit: (userId, slate) => canEditSlate(userId, slate),
    resolveListen: ({ userId, forRequest }) => aiSettings.resolveFor({ userId, feature: LISTEN_FEATURE, forRequest }),
    signedIn,
    tickets,
    openSessions: (userId) => liveStore.sessionRecord.openSessions(userId),
    switches: teamSwitches.switches,
    providerAllowed: teamSwitches.providerAllowed,
    retentionFor: teamSwitches.retentionFor,
    // the growth funnel's live-start (Cloud only, once per account: growthStep keeps to its own rules)
    onOpened: ({ userId, entry, plan }) => { if (cloud) growthStep(userId, 'live-start', liveStartKind(entry, plan)) },
  })
  const audit = api ? liveAudit(api) : null
  const pipeline = createLivePipeline({
    slates: liveSlates,
    presence,
    ai: foldAgent({ cloud, io: liveStore.usageIo }),
    store: { ...liveStore.pipeline, sessions: liveStore.sessionRecord },
    config: () => current,
    audit,
    clock: { now: Date.now, setInterval: Meteor.setInterval, clearInterval: Meteor.clearInterval },
    log,
  })
  // the sessions this server runs, by id: an action reaches the session itself (a typed "Slatebox stop")
  const localSessions = new Map()
  const sessionDeps = {
    local: {
      add: (id, session) => localSessions.set(id, session),
      remove: (id, session) => { if (localSessions.get(id) === session) localSessions.delete(id) },
    },
    redeem: (ticket) => tickets.redeem(ticket),
    prepare: (binding) => open.prepare(binding),
    allowed: (binding) => open.allowed(binding),
    meterFor: ({ binding, prepared, sessionId }) => createListenMeter({
      meter: installedMeter(), cloud, io: liveStore.usageIo, allowance: prepared.allowance, config: () => current,
      userId: binding.userId, sessionId, model: prepared.model, price: prepared.price,
    }),
    openStream: (opts) => openStream({ ...opts, connect: connectProvider, fetchFor: (baseUrl, rules) => connectionFetch(baseUrl, rules), log }),
    pipelineFor: (args) => pipeline.open(args),
    mintReconnect: async ({ binding, resume }) => (await tickets.mint({ userId: binding.userId, surface: binding.surface, slateId: binding.slateId, resume, toldAt: binding.toldAt ?? null })).ticket,
    record: liveStore.sessionRecord,
    audit,
    roster: liveStore.roster,
    transcriptFor: (args) => createTranscriptWriter({ collection: liveStore.transcripts, ...args }),
    forget: (sessionId) => forgetCall(liveStore, sessionId),
    config: () => current,
    cloud,
    newId: () => Random.id(),
    log,
  }

  // ---------- privacy, switches and the administrator's page ----------
  const listenLabel = () => {
    const resolved = resolveModel(aiControl.snapshot(), { surface: 'call.listen' })
    const ready = Boolean(resolved.enabled && resolved.route && !resolved.route.error)
    return { ready, label: ready ? (resolved.route.providerLabel || resolved.route.provider || null) : null, protocol: ready ? (resolved.route.protocol || null) : null }
  }
  const team = createLiveTeamSettings({
    orgs: {
      get: (orgId) => Organizations.findOneAsync({ _id: orgId }, { fields: { _id: 1, live: 1 } }),
      setLive: (orgId, live, byUserId) => Organizations.updateAsync({ _id: orgId }, { $set: { live: { ...live, changedBy: byUserId, changedAt: new Date() } } }),
    },
    person,
    isTeamAdmin,
    members: async (orgId) => (await Meteor.users.rawCollection().find(withMembers(orgId, { isAnonymous: { $ne: true } }), { projection: { _id: 1, profile: 1, emails: 1 }, limit: 500 }).toArray())
      .map((u) => ({ userId: u._id, name: nameOf(u) || u.emails?.[0]?.address || 'A member' })),
    // Slatebox Cloud offers the service it uses now; a self-hosted server any its administrator may bind
    offered: async () => {
      if (!cloud) return [...LISTEN_PROTOCOLS]
      const { protocol } = listenLabel()
      return protocol && LISTEN_PROTOCOLS.includes(protocol) ? [protocol] : [...LISTEN_PROTOCOLS]
    },
    config: () => current,
  })
  const me = createLivePersonSwitch({
    person,
    setOff: (userId, off) => Meteor.users.updateAsync({ _id: userId }, off ? { $set: { liveListenOff: true } } : { $unset: { liveListenOff: 1 } }),
  })
  const slateOf = async (slateId) => {
    const slate = await Slates.findOneAsync({ _id: slateId }, { fields: { shareId: 1, 'options.name': 1 } })
    return slate ? { shareId: slate.shareId ?? null, name: slate.options?.name || null } : null
  }
  const transcripts = createTranscriptService({
    transcripts: liveStore.transcripts,
    sessions: liveStore.sessions,
    person,
    isTeamAdmin,
    slateOf,
    nameOf: async (userId) => firstNameOfUser((await person(userId).catch(() => null))?.user),
    audit: (entry) => (api ? api.audit(entry) : undefined),
  })
  // After the call: the slate's action table, sending actions to an issue tracker, and its meetings as a memory
  const trackers = trackerIds(GALLERY)
  const tracked = createLiveTracked({
    findSlate: (query) => findSlate(query),
    canEdit: (userId, slate) => canEditSlate(userId, slate),
    sessions: {
      onSlate: (slateId, limit) => liveStore.sessions.find({ slateId }, { sort: { startedAt: -1 }, limit, projection: { _id: 1, userId: 1, orgId: 1, startedAt: 1, endedAt: 1 } }).toArray(),
      lease: (id, holder, ms) => liveStore.sessionRecord.lease(id, holder, ms),
      release: (id, holder) => liveStore.sessionRecord.release(id, holder),
    },
    ledger: liveStore.pipeline.ledger,
    recap: (sessionId) => liveStore.pipeline.receipts.recap(sessionId),
    notes: {
      findBoard: (slateId, key) => liveStore.pipeline.notes.findBoard(slateId, key),
      boardRows: (slateId, boardKey) => liveStore.notes.find({ slateId, boardKey, kind: { $in: ['card', 'lane'] } }, { projection: { instanceId: 1, noteId: 1, key: 1, kind: 1 } }).toArray(),
    },
    slates: liveSlates,
    members: async (orgId) => (await Meteor.users.rawCollection().find(withMembers(orgId, { isAnonymous: { $ne: true } }), { projection: { _id: 1, profile: 1, emails: 1 }, limit: 500 }).toArray())
      .map((u) => ({ userId: u._id, name: nameOf(u) || '', email: u.emails?.[0]?.address || null })),
    nameOf: async (userId) => firstNameOfUser((await person(userId).catch(() => null))?.user),
    connectors: () => connectors()?.service ?? null,
    trackerCards: () => trackers,
  })
  const settingsDoc = SystemSettings.rawCollection()
  const admin = createLiveAdmin({
    settings,
    cloud,
    stored: {
      get: () => settingsDoc.findOne({ _id: LIVE_SETTINGS_ID }),
      set: (doc, byUserId) => settingsDoc.replaceOne({ _id: LIVE_SETTINGS_ID }, { ...doc, _id: LIVE_SETTINGS_ID, updatedBy: byUserId, updatedAt: new Date() }, { upsert: true }),
    },
    refresh,
    isServerAdmin: (userId) => isAIControlAdmin(userId),
    listen: async () => listenLabel(),
    async today(at) {
      const start = new Date(Math.floor(at / DAY_MS) * DAY_MS)
      const rows = await liveStore.sessions.find({ startedAt: { $gte: start } }, { projection: { minutes: 1 }, limit: 20_000 }).toArray()
      const out = { minutes: rows.reduce((sum, row) => sum + (Number(row.minutes) || 0), 0), sessions: rows.length }
      if (cloud) {
        out.spentMicros = (await budgetState(liveStore.usageIo, { config: current, now: at })).spentMicros
        out.planMicros = (await MeterTotals.rawCollection().findOne({ _id: `global:${dayKey(at)}` }, { projection: { planMicros: 1 } }))?.planMicros || 0
      }
      return out
    },
  })

  // a call's retention in days as it is now: its teams' strictest, held to the server's most
  function retentionLookup() {
    const teams = new Map()
    const live = async (orgId) => {
      if (!orgId) return null
      if (!teams.has(orgId)) teams.set(orgId, await teamOf(orgId))
      return teams.get(orgId)
    }
    const starters = new Map()
    return async (row) => {
      if (!starters.has(row.userId)) starters.set(row.userId, (await Meteor.users.findOneAsync({ _id: row.userId }, { fields: { orgId: 1 } }))?.orgId ?? null)
      const orgIds = [...new Set([row.orgId, starters.get(row.userId)].filter(Boolean))]
      return retentionOf(await Promise.all(orgIds.map(async (id) => (await live(id)) ?? {})), current)
    }
  }
  // the sweep: each call's records once its teams' retention, as it is now, has passed
  async function sweep() {
    const out = await sweepRetention({ store: liveStore, retentionOf: retentionLookup() })
    if (out.swept) log.info?.(`[live] retention: swept ${out.swept} call(s)`)
    return out
  }
  singleton('live.retentionSweep', SWEEP_EVERY_MS, () => sweep().catch((error) => log.warn?.('[live] the retention sweep failed', error?.message)), { firstAfterMs: 60_000 })
  // calls no server carried on (a move or a Zoom pause never resumed): their recap, and a call kept
  // with no transcript forgotten, as at their own end
  async function stranded() {
    const done = await finalizeStranded({ store: liveStore, finalize: (sessionId) => pipeline.finalize(sessionId), retentionOf: retentionLookup(), log })
    if (done) log.info?.(`[live] ended ${done} call(s) no server carried on`)
    return done
  }
  // one server: two finalizing the same stranded call would each write its recap
  singleton('live.stranded', STRANDED_EVERY_MS, () => stranded().catch((error) => log.warn?.('[live] ending stranded calls failed', error?.message)))
  // ---------- Zoom ----------
  const zoomStreams = createZoomStreams(collections[ZOOM_COLLECTIONS.streams].rawCollection())
  const zoomLinks = createZoomLinks(collections[ZOOM_COLLECTIONS.links].rawCollection())
  const zoomEvents = createZoomEvents(collections[ZOOM_COLLECTIONS.events].rawCollection())
  for (const store of [zoomStreams, zoomLinks, zoomEvents]) await store.ensureIndexes().catch((error) => log.warn?.('[live] zoom indexes', error?.message))
  const zoomApp = async () => {
    const apps = await connectors()?.integrationApps?.apps?.()
    return apps?.zoom?.clientId ? apps.zoom : null
  }
  // everything kept of a person's Zoom calls (Zoom's app removed): transcripts, ledgers, the agent's
  // notes, receipts and opt-out pages (the slates themselves stay: they are the record)
  async function forgetZoomCalls(userIds) {
    const ids = (await liveStore.sessions.find({ userId: { $in: userIds }, source: { $in: ['zoom.rtms', IMPORT_SOURCE] } }, { projection: { _id: 1 } }).toArray()).map((row) => row._id)
    if (!ids.length) return 0
    await purgeCalls(liveStore, ids)
    return ids.length
  }
  const zoomReceiver = createZoomReceiver({
    streams: zoomStreams,
    links: zoomLinks,
    config: () => current,
    app: zoomApp,
    connect: connectZoom,
    startSession: ({ binding, source, handOff, onReport, onEvent }) => createCallSession({ ...sessionDeps, binding, source, handOff, onReport, onEvent, endsWithSource: false }),
    disconnect: async (userIds) => {
      const service = connectors()?.service
      return service?.disconnectRef ? service.disconnectRef(userIds, 'zoom') : { disconnected: 0 }
    },
    forgetZoomCalls,
    audit,
    clock: { now: Date.now, setInterval: Meteor.setInterval, clearInterval: Meteor.clearInterval, setTimeout: Meteor.setTimeout },
    log,
  })
  onTerminate(() => zoomReceiver.terminate())
  // which Zoom pieces are on for this person: for everyone, or through zoom.pilot
  const zoomOn = async (principal) => {
    const user = principal?.userId ? (await person(principal.userId).catch(() => null))?.user ?? null : null
    return zoomFor(current, { userId: principal?.userId ?? null, emails: confirmedEmails(user) })
  }
  const zoomCodes = createZoomCodes(collections[ZOOM_COLLECTIONS.codes].rawCollection())
  await zoomCodes.ensureIndexes().catch((error) => log.warn?.('[live] zoom code indexes', error?.message))
  const ssoOnly = (() => { try { return Boolean(ssoSettings(Meteor.settings)?.only) } catch { return false } })()
  zoomSignIn = createZoomSignIn({
    app: zoomApp,
    zoomOn,
    links: zoomLinks,
    codes: zoomCodes,
    user: (userId) => Meteor.users.findOneAsync({ _id: userId }, { fields: { _id: 1, emails: 1, isAnonymous: 1, isDisabled: 1, orgId: 1, isOrgOwner: 1, 'services.sso': 1 } }),
    ssoOnly: () => ssoOnly,
    // the team's single sign-on covers this account (Require single sign-on, or linked and not break-glass)
    teamSso: (user) => teamSsoOnly(user).catch(() => true),
  })
  // a password reset ends every session: signing in inside Zoom by the pairing too
  Accounts.onLogin((attempt) => {
    if (attempt?.methodName === 'resetPassword' && attempt.user?._id) Promise.resolve(zoomLinks.forgetSignIn(attempt.user._id)).catch(() => {})
  })
  // so does a password change (Meteor's changePassword keeps only the session that changed it)
  if (!wrapChangePassword(Meteor.server?.method_handlers, (userId) => zoomLinks.forgetSignIn(userId)) && !Meteor.server?.method_handlers?.changePassword?.forgetsZoom) {
    log.warn?.('[live] no changePassword method: a password change will not end Zoom sign-in pairings')
  }
  // and single sign-on taking the account's sessions away, or linking it (revokeCredentials)
  onCredentialsRevoked((userId) => zoomLinks.forgetSignIn(userId))
  zoomSignedIn = (userId) => {
    Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1 } })
      .then((user) => audit?.zoomPaired?.({ orgId: user?.orgId ?? null, actor: { kind: 'person', userId } }))
      .catch(() => {})
  }
  const zoomPanel = createZoomPanel({
    config: () => current,
    zoomOn,
    app: zoomApp,
    vet: (principal, input) => open.vet(principal, input),
    streams: zoomStreams,
    links: zoomLinks,
    undoable: (sessionId) => liveStore.receipts.countDocuments({ sessionId, undoneAt: null }),
  })
  const zoomImport = createZoomImport({
    config: () => current,
    cloud,
    vet: (principal, input) => open.vet(principal, input),
    readOwnTools: (principal, input) => {
      const service = connectors()?.service
      if (!service?.readOwnTools) throw Object.assign(new Error('not connected'), { code: 'not_connected' })
      return service.readOwnTools(principal, input)
    },
    pipeline,
    sessions: liveStore.sessionRecord,
    io: liveStore.usageIo,
    links: zoomLinks,
    retentionFor: teamSwitches.retentionFor,
    transcriptFor: (args) => createTranscriptWriter({ collection: liveStore.transcripts, ...args }),
    hasRef: (userId, ref) => connectors()?.service?.hasRef?.(userId, ref) ?? false,
    forget: (sessionId) => forgetCall(liveStore, sessionId),
    statusOf: (principal) => status.status(principal, {}),
    audit,
    newId: () => Random.id(),
  })
  // a Zoom sign-in, as the connectors learn whose it is (at connect, and at each use): the link
  // Zoom's app_deauthorized finds the person by, whether or not they ever used the panel or import
  onVendorAccount(({ ref, userId, account }) => {
    if (ref === 'zoom' && account?.uid) Promise.resolve(zoomLinks.link(account.uid, userId, account.aid ?? null)).catch(() => {})
  })

  addRemovalHooks({
    slatesRemoved: (ids) => slatesRemoved(liveStore, ids),
    accountRemoved: async (userId) => {
      await zoomStreams.removeForUsers([userId])
      await zoomLinks.removeUser(userId)
      await collections[ZOOM_COLLECTIONS.codes].rawCollection().deleteMany({ userId }).catch(() => {})
      return accountRemoved(liveStore, userId)
    },
  })
  // The Listening badge for everyone with the slate open: its open sessions, as listening.mjs shapes
  // them (no transcript, no provider, no cost: started, paused, where from, the starter's first name).
  publishListening({ person, sessions: collections[LIVE_COLLECTIONS.sessions] })

  // What the notice page (/live/notice) names: the services bound to listening and building now.
  function about() {
    const snap = aiControl.snapshot()
    const label = (surface) => {
      const resolved = resolveModel(snap, { surface })
      return resolved.enabled && resolved.route && !resolved.route.error ? (resolved.route.providerLabel || resolved.route.provider || null) : null
    }
    return { listen: label('call.listen'), build: label('call.build'), retentionDays: current.retentionDays }
  }

  return {
    about,
    config: () => current,
    refresh,
    status,
    store: liveStore,
    services: {
      status: status.status, usage: status.usage, open: open.open, undo: pipeline.undo, undoAll: pipeline.undoAll, catchUp: pipeline.catchUp,
      // by session, or by the slate the person listens on (shareId). "Slatebox stop" and "Slatebox opt out" are
      // obeyed, never sent to the model: by the session itself when it runs here, else through its row
      // (the session reads a stop asked within seconds) and its opt-out page's roster
      async instruct(principal, input) {
        let sessionId = input.sessionId ?? null
        if (!sessionId) {
          const slate = await findSlate({ shareId: input.shareId })
          sessionId = slate ? await liveStore.sessionRecord.openOn(principal.userId, slate._id) : null
          if (!sessionId) return { ok: false, intent: 'none', receiptId: null, code: 'not_listening', message: STEER_WORDS.notListening }
        }
        const here = localSessions.get(sessionId)
        if (here && here.userId() === principal.userId) return (await here.instruct(input.text)) || { ok: false, intent: 'none', receiptId: null, code: 'unavailable', message: STEER_WORDS.unavailable }
        const phrase = phraseIn(input.text)
        if (!phrase) return pipeline.instruct({ sessionId, userId: principal.userId, text: input.text })
        const row = await liveStore.sessionRecord.get(sessionId)
        if (!row || row.userId !== principal.userId) return { ok: false, intent: 'none', receiptId: null, code: 'not_found', message: UPDATE_WORDS.notYours }
        if (row.state === 'ended') return { ok: false, intent: 'none', receiptId: null, code: 'not_listening', message: STEER_WORDS.notListening }
        if (phrase === 'stop') {
          await liveStore.sessionRecord.askStop(sessionId)
          return { ok: true, intent: 'none', receiptId: null, code: 'stopped', message: CLOSING_WORDS.ended }
        }
        // the person who typed it: by the name the call labels them with, only once the agent heard it
        const label = speakerLabel(nameOf((await person(principal.userId))?.user) ?? '')
        const rosterId = label ? await liveStore.roster.forSession(sessionId) : null
        const done = rosterId ? await liveStore.roster.optOut(rosterId, label) : 'unknown'
        if (done === 'done') return { ok: true, intent: 'none', receiptId: null, code: 'opted_out', message: OPTOUT_WORDS.done(label) }
        return { ok: false, intent: 'none', receiptId: null, code: 'unknown_speaker', message: NOTICE_WORDS['optout-unheard'] }
      },
      optOut: createLiveOptOut({ sessions: liveStore.sessionRecord, roster: liveStore.roster }),
      me,
      team,
      admin,
      transcripts,
      tracked,
      zoom: { prepare: zoomPanel.prepare, state: zoomPanel.state, stop: zoomPanel.stop, signInCode: zoomSignIn.signInCode, forget: zoomSignIn.forgetZoom, pairings: zoomSignIn.pairings, unpair: zoomSignIn.unpair, importMeeting: zoomImport.importMeeting, meetings: zoomImport.meetings, importReady: zoomImport.importReady,
        async slates(principal) {
          const user = await Meteor.users.findOneAsync({ _id: principal.userId }, { fields: { orgId: 1 } })
          const rows = await actionDeps.listSlates({ userId: principal.userId, orgId: user?.orgId || null, scope: 'mine', limit: 10 })
          return { slates: rows.filter((row) => row.shareId).map((row) => ({ shareId: row.shareId, name: String(row.options?.name || 'Untitled slate').slice(0, 120) })) }
        },
      },
    },
    zoom: { receiver: zoomReceiver, events: zoomEvents, app: zoomApp },
    sweep,
    // the switches the Zoom paths check too (a meeting's hosts and participants' emails)
    switches: teamSwitches,
    pipeline,
    sessionDeps,
    openElsewhere: (userId, { except = [] } = {}) => liveStore.sessionRecord.openSessions(userId, { except }),
  }
}

// a row still ticking within this long counts as listening (a server that died leaves its rows open)
const LISTENING_WITHIN_MS = 3 * 60_000
const LISTENING_SWEEP_MS = 30_000
const SHARE_ID = /^[A-Za-z0-9_-]{1,128}$/

/**
 * live.listening(shareId): the slate's listening sessions, for the Listening badge. Anyone who may
 * open the slate sees it (viewers included: they should know the agent is listening), never what
 * was said. Rows go into the client-only collection liveListening, shaped by listeningRow.
 */
function publishListening({ person, sessions }) {
  Meteor.publish('live.listening', async function listening(shareId) {
    if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) return this.ready()
    const opened = await resolvePresentationSlate(shareId, this.userId)
    if (!opened?.slateBase || !opened.accessLevel) return this.ready()
    const slateId = opened.slateBase._id
    await keepSlateReadable(this, opened.slateBase, { name: `opens ${shareId}`, may: async (userId) => (await presentationRights(shareId, userId)).opens })
    const names = new Map()
    const nameOf = async (userId) => {
      if (!names.has(userId)) names.set(userId, (await person(userId).catch(() => null))?.user ?? null)
      return names.get(userId)
    }
    const shown = new Map()
    const show = async (id, doc) => {
      // a session that ended (removed: doc null) takes its row away
      const row = doc ? listeningRow(doc, { viewerId: this.userId, starter: await nameOf(doc.userId), now: Date.now(), within: LISTENING_WITHIN_MS }) : null
      const was = shown.get(id)
      if (!row) {
        if (was) { shown.delete(id); try { this.removed(LISTENING_COLLECTION, id) } catch { /* stopped */ } }
        return
      }
      shown.set(id, row)
      try {
        if (was) this.changed(LISTENING_COLLECTION, id, row)
        else this.added(LISTENING_COLLECTION, id, row)
      } catch { /* stopped */ }
    }
    const fields = { userId: 1, slateId: 1, state: 1, paused: 1, source: 1, startedAt: 1, lastTickAt: 1 }
    const docs = new Map()
    const handle = await sessions.find({ slateId, state: { $in: ['open', 'moving'] } }, { fields }).observeChangesAsync({
      added: (id, doc) => { docs.set(id, { _id: id, ...doc }); show(id, docs.get(id)) },
      changed: (id, change) => { docs.set(id, { ...docs.get(id), ...change }); show(id, docs.get(id)) },
      removed: (id) => { docs.delete(id); show(id, null) },
    })
    // a session whose server stopped ticking drops off within a minute
    const sweep = Meteor.setInterval(() => { for (const [id, doc] of docs) show(id, doc) }, LISTENING_SWEEP_MS) // per-pod: this subscription's own rows
    this.onStop(() => { handle.stop(); Meteor.clearInterval(sweep) })
    this.ready()
  })
}
