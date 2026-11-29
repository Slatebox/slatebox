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
//   4. their own, their team's and the administrator's switches for Live (switches, when given);
//   5. the administrator's hold, Cloud's daily budget, and a minute left on their allowance;
//   6. a speech-to-text provider for Listening to calls (AI control's call.listen: Slatebox's own
//      binding, or the Deepgram key under Services; never a person's own key);
//   7. fewer sessions open than one person may have (another tab: perPerson, checked again at hello);
// then a single-use ticket bound to the person, call.listen and the slate (tickets.mjs).
//
// Pure apart from the injected lookups.
import { BROWSER_SOURCES, LIVE_PATH, LIVE_PROTOCOL_VERSION } from '../../common/live/protocol.mjs'
import { CLOSING_WORDS, liveMessage } from '../../common/live/words.mjs'
import { listenPrice } from '/server/metering/prices.mjs'
import { liveAccess } from './entitlement.mjs'
import { admitSession, allowanceFor } from './allowance.mjs'
import { LISTEN_SURFACE } from './tickets.mjs'

export const LISTEN_FEATURE = 'call-listen'
// how often one person may ask for a ticket (voice.open's rule: a person turns it on, not a loop)
export const OPEN_RATE = Object.freeze({ count: 10, perMs: 60_000 })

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
  held: 'budget', budget: 'budget', 'no-edit': 'blocked', 'turned-off': 'blocked', 'no-provider': 'unavailable',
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
  const name = typeof p.name === 'string' && p.name.trim() ? p.name : [p.firstName, p.lastName].filter((x) => typeof x === 'string' && x.trim()).join(' ')
  return name.trim().slice(0, 80) || null
}

/**
 * deps: {
 *   config()             liveConfig with the administrator's stored overrides, as it stands now
 *   cloud, settings      whether this is Slatebox Cloud; Meteor.settings
 *   person(userId)       → { user, org, members } (user null if none)
 *   io                   the usage counters (store.mjs)
 *   findSlate({ slateId } | { shareId }) → { _id, shareId, orgId } | null
 *   canEdit(userId, slate) → whether they may edit it
 *   switches?({ user, org, slate }) → null | { code, message? }   the person's, team's and administrator's
 *                        own switches for Live (a later part); null where nothing turns it off
 *   resolveListen({ userId, forRequest }) → AI control's resolveFor('call-listen')
 *   signedIn?(userId)    → whether the person still has a login (checked every minute)
 *   tickets              tickets.mjs createListenTickets
 *   openSessions(userId) → their sessions open now on any server; perPerson() the most they may have
 *   limiter?             createOpenLimiter
 *   now()
 * }
 */
export function createLiveOpen(deps) {
  const { config, cloud = false, settings = {}, person, io, findSlate, canEdit, resolveListen, tickets, openSessions = async () => 0, now = Date.now } = deps
  const switches = deps.switches || (async () => null)
  const signedIn = deps.signedIn || (async () => true)
  const limiter = deps.limiter || createOpenLimiter({ now })
  const perPerson = deps.perPerson || (() => config().limits.perPerson)
  const say = (code, extra = {}) => liveMessage(code, { cloud, ...extra })
  const refuse = (code, extra = {}) => new LiveError(code, say(code, extra) || CLOSING_WORDS.unavailable, STATUS_OF[code] || 403)

  // 1 to 6, for a person and a slate: → { user, org, access, allowance, slate } or { refused: { code, plan?, lapsed? } }
  async function check(userId, slate, at) {
    const cfg = config()
    if (!cfg.enabled) return { refused: { code: 'turned-off' } }
    const { user = null, org = null, members = 1 } = (userId && (await person(userId))) || {}
    const access = liveAccess({ settings, user, org, members, now: at, cloud })
    if (!access.on) return { refused: { code: access.code, ...(access.lapsed && { lapsed: true }) } }
    if (!slate || !(await canEdit(user._id, slate))) return { refused: { code: 'no-edit', plan: access.plan } }
    const off = await switches({ user, org, slate })
    if (off) return { refused: { code: off.code || 'turned-off', message: off.message, plan: access.plan } }
    const allowance = allowanceFor({ access, userId: user._id, config: cfg, now: at })
    const admitted = await admitSession(io, { allowance, config: cfg, cloud, now: at })
    if (!admitted.ok) return { refused: { code: admitted.code, plan: access.plan } }
    return { user, org, access, allowance, slate }
  }

  // 6: the provider, its key opened when forRequest. → { choice } | { refused }
  async function provider(userId, forRequest) {
    const choice = await resolveListen({ userId, forRequest })
    if (!choice || choice.disabled) return { refused: { code: 'turned-off', message: choice?.message || null } }
    if (choice.error || !choice.connection || (forRequest && choice.connection.protocol !== 'whisper-http' && !choice.connection.apiKey)) return { refused: { code: 'no-provider' } }
    return { choice }
  }

  /**
   * input: { slateId? | shareId?, source } → { ticket, expiresAt, path, v, source, slateId } or throws LiveError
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
    if (!limiter.take(userId)) throw new LiveError('rate', 'Too many tries to start listening. Wait a minute and try again.', 429)
    const at = now()
    const slate = await findSlate(slateId !== null ? { slateId } : { shareId })
    const checked = await check(userId, slate, at)
    if (checked.refused) throw Object.assign(refuse(checked.refused.code, checked.refused), checked.refused.message ? { message: checked.refused.message } : {})
    const route = await provider(userId, false)
    if (route.refused) throw Object.assign(refuse(route.refused.code), route.refused.message ? { message: route.refused.message } : {})
    if ((await openSessions(userId)) >= perPerson()) throw new LiveError('busy', CLOSING_WORDS.another, 429)
    const { ticket, expiresAt } = await tickets.mint({ userId, surface: LISTEN_SURFACE, slateId: slate._id })
    return { ticket, expiresAt, path: LIVE_PATH, v: LIVE_PROTOCOL_VERSION, source, slateId: slate._id }
  }

  const sessionRefusal = (refused) => ({ error: REASON_OF[refused.code] || 'blocked', code: refused.code, ...(refused.message && { message: refused.message }), plan: refused.plan ?? null })

  /**
   * At hello, for a taken ticket: everything again, with the provider's key opened now.
   * → { protocol, connection, rules, model, provider, price, allowance, plan, orgId, slate, starterName }
   *   | { error: a closing reason, code, message? }
   */
  async function prepare(binding) {
    const at = now()
    if (binding?.surface !== LISTEN_SURFACE || !binding.userId || !binding.slateId) return { error: 'denied', message: CLOSING_WORDS.denied }
    const slate = await findSlate({ slateId: binding.slateId })
    const checked = await check(binding.userId, slate, at)
    if (checked.refused) return sessionRefusal(checked.refused)
    const route = await provider(binding.userId, true)
    if (route.refused) return sessionRefusal({ ...route.refused, plan: checked.access.plan })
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
    }
  }

  /**
   * Every minute: still signed in, still on a plan that includes it, still allowed to edit, no
   * switch turned off. (The hold, the budget and the minutes are the meter's.) → null | refusal
   */
  async function allowed(binding) {
    if (!(await signedIn(binding.userId))) return { reason: 'denied', message: CLOSING_WORDS.signedOut }
    const cfg = config()
    if (!cfg.enabled) return { reason: 'blocked', code: 'turned-off' }
    const { user = null, org = null, members = 1 } = (await person(binding.userId)) || {}
    const access = liveAccess({ settings, user, org, members, now: now(), cloud })
    if (!access.on) return { reason: 'plan', code: access.code, ...(access.lapsed && { lapsed: true }) }
    const slate = await findSlate({ slateId: binding.slateId })
    if (!slate || !(await canEdit(user._id, slate))) return { reason: 'blocked', code: 'no-edit' }
    const off = await switches({ user, org, slate })
    if (off) return { reason: REASON_OF[off.code] || 'blocked', code: off.code || 'turned-off', ...(off.message && { message: off.message }) }
    return null
  }

  return { open, prepare, allowed }
}
