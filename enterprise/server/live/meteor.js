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
import { Meteor } from 'meteor/meteor'
import { Mongo } from 'meteor/mongo'
import { Random } from 'meteor/random'
import WebSocket from 'ws'
import { Organizations, Slates, SystemSettings } from '/imports/api/common/models'
import { businessActive } from '/imports/api/business/membership.mjs'
import { MEMBER_FIELDS, billableMembers } from '/server/business-billing.mjs'
import { aiControl } from '/server/ai-control/index.mjs'
import { resolveModel } from '/server/ai-control/resolve.mjs'
import { tokenLike } from '/server/actions/principal.mjs'
import { aiSettings } from '/server/methods/ai/ai-settings'
import { connectionFetch, guardedLookup } from '/server/methods/ai/endpoint-policy.mjs'
import { installedMeter, runAIAction } from '/server/metering/context.mjs'
import { canEditSlate, findSlate } from '/server/common/slate-access'
import { createAppRegistry } from '/server/actions/index.mjs'
import { deps as actionDeps, idempotency } from '/server/actions/mount'
import { sessionAuthorization } from '/server/exec/conversation.mjs'
import { resolvePresentationSlate } from '/server/methods/creative-slates'
import { suggestions as suggestionStore } from '/server/agents/suggestions-meteor.js'
import { presence } from '/server/presence/meteor'
import { SlateEvents } from '/server/slate-save.js'
import req from '/server/methods/ai/req'
import { promptText } from '/server/ai-control/prompts/index.mjs'
import { LIVE_FEATURES } from '../../live/requests.mjs'
import { STEER_WORDS } from '../../common/live/words.mjs'
import { createLiveSlates } from './slates.mjs'
import { createLivePipeline } from './pipeline.mjs'
import { spendBudget } from './allowance.mjs'
import { liveConfig } from '../../live/config.mjs'
import { LIVE_COLLECTIONS, LIVE_SETTINGS_ID, createLiveStore } from './store.mjs'
import { createLiveStatus } from './status.mjs'
import { createLiveOpen, LISTEN_FEATURE } from './open.mjs'
import { createListenTickets } from './tickets.mjs'
import { createListenMeter } from './listen-meter.mjs'
import { openStream } from './stt/index.mjs'
import { liveAudit } from './audit.mjs'
import { createLiveOptOut } from './optout-route.mjs'

const collections = Object.fromEntries(Object.values(LIVE_COLLECTIONS).map((name) => [name, new Mongo.Collection(name)]))
export const liveStore = createLiveStore((name) => collections[name].rawCollection())

const REFRESH_MS = 60_000
const PERSON_FIELDS = { _id: 1, isAnonymous: 1, isDisabled: 1, emails: 1, orgId: 1, pro: 1, profile: 1 }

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
  complete: (request) => runAIAction({ feature: LIVE_FEATURES.build, kind: 'ai', userId: session.starterId, countsAsDraft: false, planPaid: true }, async (action) => {
    const before = action?.spentMicros || 0
    const turn = await req(request)
    if (cloud && action) await spendBudget(io, { micros: (action.spentMicros || 0) - before }).catch(() => {})
    return turn
  }),
})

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
 * pipeline, sessionDeps (the listen socket's sessions'), openElsewhere }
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
  const sessionDeps = {
    redeem: (ticket) => tickets.redeem(ticket),
    prepare: (binding) => open.prepare(binding),
    allowed: (binding) => open.allowed(binding),
    meterFor: ({ binding, prepared, sessionId }) => createListenMeter({
      meter: installedMeter(), cloud, io: liveStore.usageIo, allowance: prepared.allowance, config: () => current,
      userId: binding.userId, sessionId, model: prepared.model, price: prepared.price,
    }),
    openStream: (opts) => openStream({ ...opts, connect: connectProvider, fetchFor: (baseUrl, rules) => connectionFetch(baseUrl, rules), log }),
    pipelineFor: (args) => pipeline.open(args),
    mintReconnect: async ({ binding, resume }) => (await tickets.mint({ userId: binding.userId, surface: binding.surface, slateId: binding.slateId, resume })).ticket,
    record: liveStore.sessionRecord,
    audit,
    roster: liveStore.roster,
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
    services: {
      status: status.status, usage: status.usage, open: open.open, undo: pipeline.undo, undoAll: pipeline.undoAll, catchUp: pipeline.catchUp,
      // by session, or by the slate the person listens on (Ask Slatebox on that slate)
      async instruct(principal, input) {
        let sessionId = input.sessionId ?? null
        if (!sessionId) {
          const slate = await findSlate({ shareId: input.shareId })
          sessionId = slate ? await liveStore.sessionRecord.openOn(principal.userId, slate._id) : null
          if (!sessionId) return { ok: false, intent: 'none', receiptId: null, code: 'not_listening', message: STEER_WORDS.notListening }
        }
        return pipeline.instruct({ sessionId, userId: principal.userId, text: input.text })
      },
      optOut: createLiveOptOut({ sessions: liveStore.sessionRecord, roster: liveStore.roster }),
    },
    pipeline,
    sessionDeps,
    openElsewhere: (userId, { except = [] } = {}) => liveStore.sessionRecord.openSessions(userId, { except }),
  }
}
