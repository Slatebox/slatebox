// The AI meter that context.mjs runs: decide who pays, set the request's hold, record each
// provider call or fixed-price use, and release the hold when the request ends. Pure apart
// from the injected io and lookups; meteor.js supplies Mongo, tests an in-memory store.
import { aiActionsPerDay, creditsForShare, dayKey, messageFor, monthKey, proNeeded } from './policy.mjs'
import { ESTIMATES, actionCeilingMicros, actionEstimateMicros, aiCostMicros } from './prices.mjs'
import { recordUsage } from './record.mjs'
import { holdFree, holdPlan, holdStaff, holdWallet, releaseHold } from './holds.mjs'
import { DEFAULT_STAFF, staffMonthKey } from './staff.mjs'
import { addressBucket, isProxyAddress } from './client-address.mjs'
import { creditsForPool, poolMonthKey } from './pool.mjs'
import { creditsForEducation } from './education.mjs'
import { holdAllowance, peoplePerAddressOf } from './allowance.mjs'
import { DEFAULT_AGENT_ALLOWANCE, agentAddressKey, countAgentUse, holdAgentAllowance } from './agent-allowance.mjs'
import { DEFAULT_ABSORBED, absorbedCapReached } from './absorbed.mjs'

const defaultError = (code, message) => Object.assign(new Error(message), { error: code, reason: message })

/**
 * deps: { enabled(), io (holds.mjs io + record.mjs io), settings() → metering settings,
 *         decide({ userId?, kind, feature, estimateMicros, countsAsDraft, allowanceTaken?, planPaid? }) → { decision, userId, address? }
 *           (planPaid: set by server code only, for a paid plan's own feature: policy.mjs PLAN_PAID_FEATURES)
 *           (address: the caller's network address, counted on the guest route; allowanceTaken: the
 *           allowance's hold was refused, so the meter decides without it: policy.mjs route),
 *         credentials(keyOwner, feature, userId), onSpend?({ costMicros, route, kind, now }),
 *         makeError?(code, message, { userId, wallet?, allowance?, limit? }) → error, or a promise of one,
 *         onAgentAllowance?({ userId, tier, left, feature }) (a free agent request was taken: the growth funnel),
 *         placeOf?(address, at) → what a day's count for that network address is kept under, or a promise of it
 *           (address-store.mjs: a keyed hash; its bucket when left out),
 *         now?(), newId() }
 */
export function createMeter({ enabled, io, settings: loadSettings, decide, credentials, onSpend = () => {}, onAgentAllowance = () => {}, makeError = defaultError, placeOf = addressBucket, now = Date.now, newId }) {
  const meter = {
    enabled,
    async begin(opts) {
      const settings = await loadSettings()
      const kind = opts.kind || 'ai'
      const estimateMicros = opts.estimateMicros ?? actionEstimateMicros(opts.feature) ?? ESTIMATES.workshop
      const { decision, userId, address = null } = await decide({ ...opts, kind, estimateMicros })
      // makeError may be async: meteor.js adds the pay sheet's action for who was refused (refusal-pay.mjs)
      // allowance 'used-up': a free allowance ran out (limit: agent requests or personal, policy.mjs), so the refusal offers the next step
      if (!decision.ok) throw await makeError(decision.code, decision.message, { userId, ...(decision.allowance === 'used-up' && { allowance: 'used-up', limit: decision.limit }) })
      const action = {
        actionId: newId(), userId, feature: opts.feature, kind, route: decision.route, payer: decision.payer, keyOwner: decision.keyOwner,
        // a request priced whole before it starts (an infographic run, infographics/cost.mjs) may reach its own most,
        // above the feature's ceiling; an attempt that gets no answer is charged one call (perCallMicros), not the whole
        credentials: null, spentMicros: 0, estimateMicros, ceilingMicros: Math.max(actionCeilingMicros(opts.feature), Number.isFinite(opts.ceilingMicros) ? opts.ceilingMicros : 0),
        ...(Number.isFinite(opts.perCallMicros) && opts.perCallMicros > 0 && { perCallMicros: opts.perCallMicros }),
        countsAsDraft: opts.countsAsDraft !== false, hold: null, finished: false,
      }
      const at = now()
      if (decision.route === 'plan') {
        // A paid plan's own feature (policy.mjs PLAN_PAID_FEATURES): Slatebox pays from the shared
        // budget, so only its month is held, up to the AI pause; the person's counters are untouched.
        const { budget } = settings
        const hold = await holdPlan(io, {
          keys: { global: `global:${monthKey(at)}` }, ceilingMicros: action.ceilingMicros, estimateMicros,
          globalCap: Math.floor(budget.monthlyMicros * budget.pauseAiAt / 100), now: at,
        })
        if (!hold.ok) throw await makeError(hold.code, messageFor(hold.code, null, settings), { userId })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
      } else if (decision.route === 'staff') {
        // Slatebox staff (staff.mjs): only the staff month counter is held, up to the staff monthly safety cap
        const hold = await holdStaff(io, {
          keys: { staff: staffMonthKey(monthKey(at)) }, ceilingMicros: action.ceilingMicros, estimateMicros,
          capMicros: settings.staffMonthlyCapMicros ?? DEFAULT_STAFF.staffMonthlyCapMicros, now: at,
        })
        if (!hold.ok) throw await makeError(hold.code, messageFor(hold.code, null, settings), { userId })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
      } else if (decision.route === 'byok') {
        action.credentials = await credentials(decision.keyOwner, opts.feature, userId)
      } else if (decision.route === 'allowance' && decision.allowance.agent === true) {
        // The free agent allowance (agent-allowance.mjs): one of today's agent requests, the person's and
        // their address's, with the request's most possible spend set aside on the person's day, Cloud's day
        // and the shared budget's month. A guest or an unconfirmed member whose address is not known gets
        // none (accounts like theirs cost nothing to make). Refused: the meter decides again without it.
        const { budget } = settings
        const agentAllowance = settings.agentAllowance || DEFAULT_AGENT_ALLOWANCE
        const { tier, perDay, perAddress, counts } = decision.allowance
        const place = address && !isProxyAddress(address) ? await placeOf(address, at) : null
        if (tier !== 'member' && !place) return meter.begin({ ...opts, allowanceTaken: 'no-address' })
        const hold = await holdAgentAllowance(io, {
          tier, perDay, perAddress, counts,
          keys: { day: `user:${decision.payer.id}:${dayKey(at)}`, global: `global:${monthKey(at)}`, globalDay: `global:${dayKey(at)}`, ...(place && { address: agentAddressKey(tier, place, dayKey(at)) }) },
          ceilingMicros: action.ceilingMicros, estimateMicros, globalCap: Math.floor(budget.monthlyMicros * budget.pauseAiAt / 100),
          personMicrosPerDay: agentAllowance.personMicrosPerDay, cloudMicrosPerDay: agentAllowance.cloudMicrosPerDay,
          guestCloudMicrosPerDay: agentAllowance.guestCloudMicrosPerDay, guestMicrosPerAddressPerDay: agentAllowance.guestMicrosPerAddressPerDay, now: at,
        })
        if (!hold.ok) return meter.begin({ ...opts, allowanceTaken: hold.code })
        action.hold = hold
        // a request stopped at its share, below the feature's own ceiling, says so in the allowance's words (context.mjs)
        if (hold.holdMicros < action.ceilingMicros) action.agentShare = true
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
        if (hold.counted) {
          // how many are left after this one (a slate's conversation says so when few are left: openai.js)
          action.agentAllowance = { tier, perDay, left: hold.left, ...(hold.network && { network: true }) }
          try { await onAgentAllowance({ userId, tier, left: hold.left, feature: opts.feature }) } catch { /* never stops the request */ }
        }
      } else if (decision.route === 'allowance') {
        // The personalization allowance (allowance.mjs): one of today's uses, taken atomically, and the
        // request's most possible spend set aside on the shared budget. Lost to a request running at the
        // same moment (or the budget's ceiling): the meter decides again, without the allowance.
        // The caller's network address shares out the allowance too (allowance.mjs PEOPLE_PER_ADDRESS),
        // so throwaway accounts made from one place get no more; an address that stands for many
        // callers (the cluster's own) is not counted.
        const { budget } = settings
        const place = address && !isProxyAddress(address) ? await placeOf(address, at) : null
        // The guest allowance keeps its own count per address (`address:guest:…`), with its own share (perAddress).
        // With no caller's address known it is not given: guest accounts are free to make, so without the
        // address's count one place could take any number of guests' allowances (allowance.mjs GUEST_NO_ADDRESS).
        const guest = decision.allowance.guest === true
        if (guest && !place) return meter.begin({ ...opts, allowanceTaken: 'no-address' })
        // A guest's start page use also counts in what all guests may cost Cloud a day (the free agent allowance's
        // guestCloudMicrosPerDay), so guests from many networks never pass it (allowance.mjs holdAllowance).
        const guestCloud = guest ? (settings.agentAllowance || DEFAULT_AGENT_ALLOWANCE).guestCloudMicrosPerDay : null
        const hold = await holdAllowance(io, {
          feature: decision.allowance.feature, perDay: decision.allowance.perDay, peoplePerAddress: peoplePerAddressOf(settings), ...(guest && { perAddress: decision.allowance.perAddress, guestCloudMicrosPerDay: guestCloud }),
          keys: { day: `user:${decision.payer.id}:${dayKey(at)}`, global: `global:${monthKey(at)}`, ...(place && { address: `address:${guest ? 'guest:' : ''}${place}:${dayKey(at)}` }), ...(guest && { globalDay: `global:${dayKey(at)}` }) },
          ceilingMicros: action.ceilingMicros, estimateMicros, globalCap: Math.floor(budget.monthlyMicros * budget.pauseAiAt / 100), now: at,
        })
        if (!hold.ok) return meter.begin({ ...opts, allowanceTaken: hold.code })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
      } else if (decision.route === 'free') {
        // The guest route (policy.mjs) has its own daily count, per person and per address.
        const place = decision.guest && addressBucket(address) ? await placeOf(address, at) : null
        const hold = await holdFree(io, {
          payerId: decision.payer.id, kind, countsAsDraft: opts.countsAsDraft,
          draftsPerDay: decision.draftsPerDay ?? aiActionsPerDay(settings, decision.level ?? 0),
          ...(decision.guest && { draftsCode: 'presentations-today', address: place && { id: place, perDay: decision.perAddressPerDay } }),
          // the guest route's day is its own (policy.mjs free.guestMicrosPerDay), never Pro's
          ...(decision.guest && { dayMicros: settings.free.guestMicrosPerDay }),
          // the month's AI is the person's share of it in the month Pro starts or ends (policy.mjs route)
          estimateMicros, ceilingMicros: action.ceilingMicros, now: at,
          // a Business member draws on the team's pool: its month counter and all its members' amounts (pool.mjs)
          // a verified teacher or staff member: Pro's amounts, or the education ones an administrator set (education.mjs)
          settings: decision.pool ? creditsForPool(settings, decision.pool) : decision.education ? creditsForEducation(settings) : creditsForShare(settings, decision.creditShare),
          ...(decision.pool && { monthCounter: poolMonthKey(decision.pool.id, at) }),
          // Pro credits are bounded by the person's own caps, not the shared budget (policy.mjs)
          enforceGlobal: decision.pro !== true,
        })
        if (!hold.ok) throw await makeError(hold.code, messageFor(hold.code, decision, settings), { userId })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
      } else if (decision.route === 'balance') {
        const hold = await holdWallet(io, {
          walletId: `${decision.payer.type}:${decision.payer.id}`, estimateMicros, ceilingMicros: action.ceilingMicros, marginPercent: settings.marginPercent, now: at,
        })
        if (!hold.ok) throw await makeError(hold.code, messageFor(hold.code, null, settings), { userId, wallet: decision.payer.type === 'org' ? 'team' : 'me' })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.ceilingMicros)
      }
      return action
    },
    async record(action, entry) {
      const settings = await loadSettings()
      const at = now()
      const kind = entry.kind || 'ai'
      const costMicros = entry.costMicros ?? aiCostMicros({ model: entry.model, usage: entry.usage, connection: entry.connection ?? null, provider: entry.provider ?? null }).costMicros
      // an errored attempt (entry.absorbed, context.mjs) is Slatebox's cost, never the person's; an own key's stays theirs
      const absorbed = entry.absorbed === true && action.route !== 'byok'
      const route = absorbed ? 'absorbed' : action.route
      const out = await recordUsage(io, {
        ref: entry.ref, payer: action.payer, actorId: action.userId, kind, route, feature: action.feature,
        model: entry.model, units: entry.usage?.totalTokens ?? 1, costMicros, now: at, settings, hold: action.hold,
        ...(absorbed && { absorbedFrom: action.route }),
      })
      if (out.duplicate) return { costMicros: 0, absorbed }
      await onSpend({ costMicros, route, kind, now: at })
      return { costMicros, absorbed }
    },
    // A request that took no use when it started (routing a conversation message) is an agent request after
    // all (it edits the slate): it takes its use now (agent-allowance.mjs countAgentUse). false: none is left.
    async countAgentUse(action) {
      const hold = action?.hold
      if (!hold?.agent || hold.counted) return true
      const counted = await countAgentUse(io, hold, now())
      if (!counted.ok) return false
      action.agentAllowance = { tier: hold.tier, perDay: hold.perDay, left: counted.left, ...(counted.network && { network: true }) }
      try { await onAgentAllowance({ userId: action.userId, tier: hold.tier, left: counted.left, feature: action.feature }) } catch { /* never stops the request */ }
      return true
    },
    // Whether the included amount is Pro's here (settings.free.proRequiredFrom), so a new account has none of its own.
    async needsPro() {
      return proNeeded(await loadSettings(), now())
    },
    // Whether today's failed attempts reached their ceiling (absorbed.mjs): then req.js makes one attempt only.
    async absorbedCapReached() {
      const settings = await loadSettings()
      const day = await io.get('counters', `global:${dayKey(now())}`)
      return absorbedCapReached({ absorbedMicros: day?.absorbedMicros || 0, dailyMicros: settings.absorbed?.dailyMicros ?? DEFAULT_ABSORBED.dailyMicros })
    },
    async finish(action, { ok }) {
      action.finished = true
      await releaseHold(io, action.hold, { ok }, now())
    },
  }
  return meter
}
