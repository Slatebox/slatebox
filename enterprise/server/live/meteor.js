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
// neither is anything said: what is heard goes to the pipeline that builds the slate.
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import WebSocket from 'ws'
import { Organizations, SystemSettings } from '/imports/api/common/models'
import { businessActive } from '/imports/api/business/membership.mjs'
import { MEMBER_FIELDS, billableMembers } from '/server/business-billing.mjs'
import { aiControl } from '/server/ai-control/index.mjs'
import { resolveModel } from '/server/ai-control/resolve.mjs'
import { tokenLike } from '/server/actions/principal.mjs'
import { aiSettings } from '/server/methods/ai/ai-settings'
import { connectionFetch, guardedLookup } from '/server/methods/ai/endpoint-policy.mjs'
import { installedMeter } from '/server/metering/context.mjs'
import { canEditSlate, findSlate } from '/server/common/slate-access'
import { liveConfig } from '../../live/config.mjs'
import { LIVE_COLLECTIONS, LIVE_SETTINGS_ID, createLiveStore } from './store.mjs'
import { createLiveStatus } from './status.mjs'
import { createLiveOpen, LISTEN_FEATURE } from './open.mjs'
import { createListenTickets } from './tickets.mjs'
import { createListenMeter } from './listen-meter.mjs'
import { openStream } from './stt/index.mjs'
import { liveAudit } from './audit.mjs'

const collections = Object.fromEntries(Object.values(LIVE_COLLECTIONS).map((name) => [name, new Mongo.Collection(name)]))
export const liveStore = createLiveStore((name) => collections[name].rawCollection())

const REFRESH_MS = 60_000
const PERSON_FIELDS = { _id: 1, isAnonymous: 1, isDisabled: 1, emails: 1, orgId: 1, pro: 1, profile: 1 }

// What builds the slate from what is heard (a later part sets it): ({ session, emit }) → sink.
let pipelineFor = null
export const setLivePipeline = (fn) => { pipelineFor = typeof fn === 'function' ? fn : null }

// The provider's socket: its key in a header, never the URL; its address looked up with the rules of
// the server's level (a name that resolves to a private address is refused where they say so).
function connectProvider(url, headers, { rules = null } = {}) {
  return new WebSocket(url, { headers, perMessageDeflate: false, maxPayload: 1024 * 1024, handshakeTimeout: 15000, ...(rules && { lookup: guardedLookup(rules) }) })
}

// Still signed in: an account with a login (signing out everywhere stops the agent within a minute).
async function signedIn(userId) {
  const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { isAnonymous: 1, 'services.resume.loginTokens': 1 } })
  return Boolean(user && !user.isAnonymous && (user.services?.resume?.loginTokens || []).length)
}

/**
 * Starts Live's gating on this server. cloud: Slatebox Cloud by its key (context.via === 'cloud').
 * api: the enterprise host's (its audit). → { config(), refresh(), status, store, services (the actions'),
 * sessionDeps (the listen socket's sessions'), openElsewhere }
 */
export async function startLiveGating({ settings, cloud, log = console, api = null }) {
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
  Meteor.setInterval(() => refresh().catch((error) => log.warn?.('[live] stored settings could not be read', error?.message)), REFRESH_MS)

  async function person(userId) {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: PERSON_FIELDS })
    if (!user) return { user: null }
    const org = user.orgId ? await Organizations.findOneAsync({ _id: user.orgId }, { fields: { _id: 1, business: 1 } }) : null
    // the seats a team pays for: Stripe's quantity when bought in the app, else its joined members
    let members = 1
    if (org && businessActive(org) && !Number.isInteger(org.business?.members)) {
      members = billableMembers(await Meteor.users.rawCollection().find({ orgId: org._id }, { projection: MEMBER_FIELDS }).toArray())
    }
    return { user, org, members }
  }
  const status = createLiveStatus({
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
  })
  const audit = api ? liveAudit(api) : null
  const sessionDeps = {
    redeem: (ticket) => tickets.redeem(ticket),
    prepare: (binding) => open.prepare(binding),
    allowed: (binding) => open.allowed(binding),
    meterFor: ({ binding, prepared, sessionId }) => createListenMeter({
      meter: installedMeter(), cloud, io: liveStore.usageIo, allowance: prepared.allowance, config: () => current,
      userId: binding.userId, sessionId, model: prepared.model, price: prepared.price,
    }),
    openStream: (opts) => openStream({ ...opts, connect: connectProvider, fetchFor: (baseUrl, rules) => connectionFetch(baseUrl, rules), log }),
    pipelineFor: (args) => (pipelineFor ? pipelineFor(args) : null),
    mintReconnect: async ({ binding, resume }) => (await tickets.mint({ userId: binding.userId, surface: binding.surface, slateId: binding.slateId, resume })).ticket,
    record: liveStore.sessionRecord,
    audit,
    config: () => current,
    cloud,
    newId: () => Random.id(),
    log,
  }
  return {
    config: () => current,
    refresh,
    status,
    store: liveStore,
    services: { status: status.status, usage: status.usage, open: open.open },
    sessionDeps,
    openElsewhere: (userId, { except = [] } = {}) => liveStore.sessionRecord.openSessions(userId, { except }),
  }
}
