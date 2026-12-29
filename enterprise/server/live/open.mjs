// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// live.open, and what the listen socket checks again at hello and every minute. Everything is
// checked when the browser asks for a ticket, while the person's login is the one DDP already
// checked, and again at hello (a ticket lives 60 seconds) and each minute after:
//   1. Live is on here, and the person has an account (no guest, no disabled account);
//   2. their plan includes it (entitlement.mjs: on Slatebox Cloud, Pro or a Business team; a
//      self-hosted server, every signed-in account);
//   3. they may edit the slate (the agent saves as them: it can do no more than they could);
//   4. their own, their team's and the administrator's switches for Live (team-settings.mjs: the
//      person's 'Let the agent listen in my calls', the team's 'The agent may listen to calls', who
//      may start it, its blocked domains; the administrator's install switch, config on);
//   5. the administrator's hold, Cloud's daily budget, and a minute left on their allowance;
//   6. a speech-to-text provider for Listening to calls (AI control's call.listen: Slatebox's own
//      binding, or the Deepgram key under Services; never a person's own key), of a kind the teams
//      involved allow (providerAllowed);
//   7. fewer sessions open than one person may have (another tab: perPerson, checked again at hello);
//   8. the person told the room (Tell the room) shortly before: toldAt, within TOLD_WITHIN_MS, never
//      ahead of the clock. Listening never starts unannounced; the session records when.
// then a single-use ticket bound to the person, call.listen and the slate (tickets.mjs), carrying toldAt.
// A meeting link, when given, goes to the switches (a team's blocked call domains). At hello the
// session is also told how long its transcript is kept (retentionFor: the teams' strictest, held to
// the server's most; 0 writes none).
//
// Pure apart from the injected lookups.
import { BROWSER_SOURCES, LIVE_PATH, LIVE_PROTOCOL_VERSION } from '../../common/live/protocol.mjs'
import { CLOSING_WORDS, liveMessage, liveWords } from '../../common/live/words.mjs'
import { listenPrice } from '/server/metering/prices.mjs'
import { liveAccess } from './entitlement.mjs'
import { admitSeat } from './allowance.mjs'
import { LISTEN_SURFACE } from './tickets.mjs'
import { namePart, shownName } from '/imports/api/common/person-name.mjs'

export const LISTEN_FEATURE = 'call-listen'
// how often one person may ask for a ticket (voice.open's rule: a person turns it on, not a loop)
export const OPEN_RATE = Object.freeze({ count: 10, perMs: 60_000 })
// Tell the room counts for this long before Start (the dialog stays open while people read it)
export const TOLD_WITHIN_MS = 2 * 60 * 60_000
const TOLD_AHEAD_MS = 2 * 60_000
const MEETING_LINK_MAX = 500

/** toldAt as live.open takes it (an ISO time or epoch ms) → epoch ms, or null when absent or unreadable. */
export function toldTime(value) {
  if (value === undefined || value === null || value === '') return null
  const at = typeof value === 'number' ? value : typeof value === 'string' ? Date.parse(value) : NaN
  return Number.isFinite(at) ? at : NaN
}

/** A meeting link, as the switches read it: an http(s) address of at most 500 characters, or null. */
export function meetingLinkOf(value) {
  if (typeof value !== 'string' || !value.trim()) return null
  const text = value.trim()
  if (text.length > MEETING_LINK_MAX) return undefined
  try {
    const url = new URL(text)
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.href : undefined
  } catch {
    return undefined
  }
}

export class LiveError extends Error {
  constructor(code, message, status = 403) {
    super(message)
    this.name = 'LiveError'
    this.code = code
    this.status = status
  }
}

// which closing reason a refusal's code ends a session with
export const REASON_OF = Object.freeze({
  'needs-account': 'plan', 'needs-confirmed-email': 'plan', 'needs-plan': 'plan', 'allowance-off': 'plan', 'allowance-used': 'plan',
  held: 'budget', budget: 'budget', 'no-edit': 'blocked', 'turned-off': 'blocked', student: 'blocked', 'no-provider': 'unavailable',
  'team-off': 'blocked', 'not-starter': 'blocked', 'blocked-domain': 'blocked', 'provider-blocked': 'blocked', 'person-off': 'blocked',
})
const STATUS_OF = Object.freeze({ 'no-provider': 503, invalid: 400, busy: 429, rate: 429 })

const SLATE_ID = /^[A-Za-z0-9_-]{1,128}$/

/** A sliding count of tickets asked for, per person (in memory: a person's tickets come from one server's DDP). */
export function createOpenLimiter({ count = OPEN_RATE.count, perMs = OPEN_RATE.perMs, now = Date.now } = {}) {
  const asked = new Map()
  return {
    take(userId) {
      const at = now()
      const recent = (asked.get(userId) || []).filter((t) => at - t < perMs)
      if (recent.length >= count) {
        asked.set(userId, recent)
        return false
      }
      recent.push(at)
      asked.set(userId, recent)
      if (asked.size > 10_000) asked.delete(asked.keys().next().value)
      return true
    },
  }
}

/** A person's name as Daily and Zoom label them (the opt-out of the person who started the agent). */
export function nameOf(user) {
  const p = user?.profile || {}
  const name = namePart(p.name) || shownName(user)
  return name.trim().slice(0, 80) || null
}

/**
 * deps: {
 *   config()             liveConfig with the administrator's stored overrides, as it stands now
 *   cloud, settings      whether this is Slatebox Cloud; Meteor.settings
 *   person(userId, slate) → { user, org, members, pools? } (user null if none; pools: the Business seats their hours may
 *                        come from on this slate, in order: metering/meteor.js seatPools)
 *   io                   the usage counters (store.mjs)
 *   findSlate({ slateId } | { shareId }) → { _id, shareId, orgId } | null
 *   canEdit(userId, slate) → whether they may edit it
 *   switches?({ user, org, slate, meetingLink? }) → null | { code, message? }   the person's and the
 *                        teams' own switches for Live (team-settings.mjs); null where nothing turns it off
 *   providerAllowed?({ user, org, slate, protocol }) → whether the teams allow this speech-to-text kind
 *   retentionFor?({ user, org, slate }) → days the session's transcript is kept (0: none)
 *   resolveListen({ userId, forRequest }) → AI control's resolveFor('call-listen')
 *   signedIn?(userId)    → whether the person still has a login (checked every minute)
 *   tickets              tickets.mjs createListenTickets
 *   openSessions(userId) → their sessions open now on any server; perPerson() the most they may have
 *   onOpened?({ userId, entry, plan }) → a ticket was handed out (the growth funnel's live-start; never waited on,
 *                        never fails live.open). entry: where Start was pressed, as the page said (LIVE_START_ENTRIES)
 *   limiter?             createOpenLimiter
 *   now()
 * }
 */
export function createLiveOpen(deps) {
  const { config, cloud = false, settings = {}, person, io, findSlate, canEdit, resolveListen, tickets, openSessions = async () => 0, now = Date.now } = deps
  const switches = deps.switches || (async () => null)
  const providerAllowed = deps.providerAllowed || (async () => true)
  const retentionFor = deps.retentionFor || (async () => config().retentionDays)
  const signedIn = deps.signedIn || (async () => true)
  const limiter = deps.limiter || createOpenLimiter({ now })
  const perPerson = deps.perPerson || (() => config().limits.perPerson)
  const onOpened = deps.onOpened || (() => {})
  // a free account's one try (Slatebox Cloud only): liveConfig's allowances.tryMinutes
  const tryMinutesOf = (cfg) => (cloud ? cfg?.allowances?.tryMinutes ?? 0 : 0)
  const say = (code, extra = {}) => liveMessage(code, { cloud, ...extra })
  const refuse = (code, extra = {}) => new LiveError(code, say(code, extra) || CLOSING_WORDS.unavailable, STATUS_OF[code] || 403)

  // 1 to 6, for a person and a slate: → { user, org, access, allowance, slate } or { refused: { code, plan?, lapsed? } }
  async function check(userId, slate, at, meetingLink = null, { running = false, importing = false } = {}) {
    const cfg = config()
    if (!cfg.enabled || cfg.on === false) return { refused: { code: 'turned-off' } }
    const { user = null, org = null, members = 1, pools = null } = (userId && (await person(userId, slate))) || {}
    const may = liveAccess({ settings, user, org, members, pools, now: at, cloud, tryMinutes: tryMinutesOf(cfg) })
    if (!may.on) return { refused: { code: may.code, ...(may.lapsed && { lapsed: true }), ...(may.educationLapsed && { educationLapsed: true }) } }
    if (!slate || !(await canEdit(user._id, slate))) return { refused: { code: 'no-edit', plan: may.plan } }
    const off = await switches({ user, org, slate, ...(meetingLink && { meetingLink }), ...(importing && { importing }) })
    if (off) return { refused: { code: off.code || 'turned-off', message: off.message, plan: may.plan } }
    const { access, allowance, admitted } = await admitSeat(io, { access: may, pools, userId: user._id, config: cfg, cloud, now: at, running })
    if (!admitted.ok) return { refused: { code: admitted.code, plan: access.plan } }
    return { user, org, access, allowance, slate }
  }

  // 6: the provider, its key opened when forRequest, of a kind the teams allow. → { choice } | { refused }
  async function provider(checked, forRequest) {
    const choice = await resolveListen({ userId: checked.user._id, forRequest })
    if (!choice || choice.disabled) return { refused: { code: 'turned-off', message: choice?.message || null } }
    if (choice.error || !choice.connection || (forRequest && choice.connection.protocol !== 'whisper-http' && !choice.connection.apiKey)) return { refused: { code: 'no-provider' } }
    if (!(await providerAllowed({ user: checked.user, org: checked.org, slate: checked.slate, protocol: choice.connection.protocol }))) return { refused: { code: 'provider-blocked' } }
    return { choice }
  }

  /**
   * input: { slateId? | shareId?, source, toldAt, meetingLink?, entry? } → { ticket, expiresAt, path, v, source, slateId, toldAt } or throws LiveError
   * entry: where Start was pressed (the growth funnel's tag; an unknown one is counted as 'other', never refused)
   */
  async function open(principal, input = {}) {
    const userId = principal?.kind === 'person' ? principal.userId : null
    if (!userId) throw refuse('needs-account')
    const slateId = input?.slateId ?? null
    const shareId = input?.shareId ?? null
    const source = input?.source ?? 'device'
    if ((slateId === null) === (shareId === null)) throw new LiveError('invalid', 'Name the slate to listen on, by its id or its share id.', 400)
    if (![slateId, shareId].filter((x) => x !== null).every((x) => typeof x === 'string' && SLATE_ID.test(x))) throw new LiveError('invalid', 'Name the slate to listen on, by its id or its share id.', 400)
    if (!BROWSER_SOURCES.includes(source)) throw new LiveError('invalid', `The audio comes from ${BROWSER_SOURCES.join(' or ')}.`, 400)
    const toldAt = toldTime(input?.toldAt)
    if (Number.isNaN(toldAt)) throw new LiveError('invalid', 'toldAt is the time the room was told.', 400)
    const meetingLink = meetingLinkOf(input?.meetingLink)
    if (meetingLink === undefined) throw new LiveError('invalid', 'The meeting link is a web address (https://…).', 400)
    if (!limiter.take(userId)) throw new LiveError('rate', 'Too many tries to start listening. Wait a minute and try again.', 429)
    const at = now()
    const slate = await findSlate(slateId !== null ? { slateId } : { shareId })
    const checked = await check(userId, slate, at, meetingLink)
    if (checked.refused) throw Object.assign(refuse(checked.refused.code, checked.refused), checked.refused.message ? { message: checked.refused.message } : {})
    // 8: the room was told first (after the plan's checks, so a free account is told about the plan)
    if (toldAt === null || toldAt < at - TOLD_WITHIN_MS || toldAt > at + TOLD_AHEAD_MS) throw new LiveError('not-told', liveWords({ cloud }).mustTell, 400)
    const route = await provider(checked, false)
    if (route.refused) throw Object.assign(refuse(route.refused.code), route.refused.message ? { message: route.refused.message } : {})
    if ((await openSessions(userId)) >= perPerson()) throw new LiveError('busy', CLOSING_WORDS.another, 429)
    const { ticket, expiresAt } = await tickets.mint({ userId, surface: LISTEN_SURFACE, slateId: slate._id, toldAt })
    try {
      onOpened({ userId, entry: typeof input?.entry === 'string' ? input.entry : null, plan: checked.access.plan })
    } catch { /* the funnel's count never stops listening */ }
    return { ticket, expiresAt, path: LIVE_PATH, v: LIVE_PROTOCOL_VERSION, source, slateId: slate._id, toldAt }
  }

  /**
   * 1 to 7 for a session that comes in from a server (Zoom's side panel asks before Zoom streams):
   * the same checks as live.open, without a ticket. An after-call import (listen false) needs no
   * speech-to-text provider and no free session.
   * → { slate, plan, starterName, allowance, user, org } or throws LiveError
   */
  async function vet(principal, { slateId = null, shareId = null, meetingLink = null, listen = true } = {}) {
    // a person, or their agent's token (live.zoom.import): the same checks, never more
    const userId = ['person', 'agent'].includes(principal?.kind) ? principal.userId : null
    if (!userId) throw refuse('needs-account')
    if (!limiter.take(userId)) throw new LiveError('rate', 'Too many tries to start listening. Wait a minute and try again.', 429)
    const slate = await findSlate(slateId !== null ? { slateId } : { shareId })
    const checked = await check(userId, slate, now(), meetingLink, { importing: !listen })
    if (checked.refused) throw Object.assign(refuse(checked.refused.code, checked.refused), checked.refused.message ? { message: checked.refused.message } : {})
    if (listen) {
      const route = await provider(checked, false)
      if (route.refused) throw Object.assign(refuse(route.refused.code), route.refused.message ? { message: route.refused.message } : {})
      if ((await openSessions(userId)) >= perPerson()) throw new LiveError('busy', CLOSING_WORDS.another, 429)
    }
    return { slate, plan: checked.access.plan, starterName: nameOf(checked.user), allowance: checked.allowance, user: checked.user, org: checked.org }
  }

  const sessionRefusal = (refused) => ({ error: REASON_OF[refused.code] || 'blocked', code: refused.code, ...(refused.message && { message: refused.message }), plan: refused.plan ?? null })

  /**
   * At hello, for a taken ticket: everything again, with the provider's key opened now.
   * → { protocol, connection, rules, model, provider, price, allowance, plan, orgId, slate, starterName, retentionDays }
   *   | { error: a closing reason, code, message? }
   */
  async function prepare(binding) {
    const at = now()
    if (binding?.surface !== LISTEN_SURFACE || !binding.userId || !binding.slateId) return { error: 'denied', message: CLOSING_WORDS.denied }
    const slate = await findSlate({ slateId: binding.slateId })
    // a session carried on from another server (resume) is a running one: no new-session gate stops it
    const checked = await check(binding.userId, slate, at, null, { running: Boolean(binding.resume?.sessionId) })
    if (checked.refused) return sessionRefusal(checked.refused)
    const route = await provider(checked, true)
    if (route.refused) return sessionRefusal({ ...route.refused, plan: checked.access.plan })
    const days = Number(await retentionFor({ user: checked.user, org: checked.org, slate }))
    const connection = route.choice.connection
    return {
      protocol: connection.protocol,
      connection: { baseUrl: connection.baseUrl, apiKey: connection.apiKey ?? null, model: connection.model, auth: connection.auth ?? null },
      rules: route.choice.rules ?? null,
      model: connection.model,
      provider: route.choice.provider || connection.type || connection.name || null,
      price: listenPrice(connection.model, connection.prices ?? null),
      allowance: checked.allowance,
      plan: checked.access.plan,
      orgId: slate.orgId ?? checked.user.orgId ?? null,
      slate: { id: slate._id, shareId: slate.shareId ?? null },
      starterName: nameOf(checked.user),
      retentionDays: Number.isInteger(days) && days > 0 ? days : 0,
    }
  }

  /**
   * Every minute: still signed in, still on a plan that includes it, still allowed to edit, no
   * switch turned off. (The hold, the budget and the minutes are the meter's.) → null | refusal
   */
  async function allowed(binding) {
    if (!(await signedIn(binding.userId))) return { reason: 'denied', message: CLOSING_WORDS.signedOut }
    const cfg = config()
    if (!cfg.enabled || cfg.on === false) return { reason: 'blocked', code: 'turned-off' }
    const slate = await findSlate({ slateId: binding.slateId })
    const { user = null, org = null, members = 1, pools = null } = (await person(binding.userId, slate)) || {}
    const access = liveAccess({ settings, user, org, members, pools, now: now(), cloud, tryMinutes: tryMinutesOf(cfg) })
    if (!access.on) return { reason: 'plan', code: access.code, ...(access.lapsed && { lapsed: true }), ...(access.educationLapsed && { educationLapsed: true }) }
    if (!slate || !(await canEdit(user._id, slate))) return { reason: 'blocked', code: 'no-edit' }
    const off = await switches({ user, org, slate })
    if (off) return { reason: REASON_OF[off.code] || 'blocked', code: off.code || 'turned-off', ...(off.message && { message: off.message }) }
    return null
  }

  return { open, prepare, allowed, vet }
}
