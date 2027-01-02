// The AI meter that context.mjs runs: decide who pays, set the request's hold, record each
// provider call or fixed-price use, and release the hold when the request ends. Pure apart
// from the injected io and lookups; meteor.js supplies Mongo, tests an in-memory store.
import { aiActionsPerDay, creditsForShare, dayKey, messageFor, monthKey, proNeeded } from './policy.mjs'
import { ESTIMATES, actionCeilingMicros, actionEstimateMicros, aiCostMicros } from './prices.mjs'
import { meterEvent, recordUsage } from './record.mjs'
import { holdFree, holdPlan, holdStaff, holdWallet, lowerHold, raiseHold, releaseHold, takeFromHold, withMargin } from './holds.mjs'
import { DEFAULT_STAFF, staffMonthKey } from './staff.mjs'
import { addressBucket, isProxyAddress } from './client-address.mjs'
import { creditsForPool, poolMonthKey } from './pool.mjs'
import { creditsForEducation } from './education.mjs'
import { holdAllowance, peoplePerAddressOf } from './allowance.mjs'
import { DEFAULT_AGENT_ALLOWANCE, SMALL_REQUEST_MICROS, agentAddressKey, countAgentUse, holdAgentAllowance, sharesGuestCount, AGENT_FIELD } from './agent-allowance.mjs'
import { DEFAULT_ABSORBED, absorbedCapReached } from './absorbed.mjs'
import { rowsOf } from './open-charges.mjs'
import { REFUND_WAITS_MS } from './refunds.mjs'
import { giveBackDrawing, giveBackTry, givenBackMost, takeLoss, takeTry, tryCost } from './nothing-made.mjs'
import { billTerms } from './when-made.mjs'
import { heldByPlans } from './waiting-plans.mjs'
import { costOf, triesOf } from './context.mjs'
import { DEFAULT_NOTHING_MADE, designsPausedWords, LIMIT_CODE, PAYER_MICROS, TOO_MANY_CODE, tooManyWords, LOSS_MOST_MICROS, MANY_RUNNING_CODE, manyRunningWords } from './unmade-limit.mjs'

const defaultError = (code, message) => Object.assign(new Error(message), { error: code, reason: message })

/**
 * deps: { enabled(), io (holds.mjs io + record.mjs io), settings() → metering settings,
 *         decide({ userId?, kind, feature, estimateMicros, countsAsDraft, allowanceTaken?, shortMicros?, planPaid? }) → { decision, userId, address? }
 *           (planPaid: set by server code only, for a paid plan's own feature: policy.mjs PLAN_PAID_FEATURES)
 *           (address: the caller's network address, counted on the guest route; allowanceTaken: the
 *           allowance's hold was refused, so the meter decides without it: policy.mjs route; shortMicros: by how much),
 *         credentials(keyOwner, feature, userId), onSpend?({ costMicros, route, kind, now }),
 *         makeError?(code, message, { userId, wallet?, allowance?, limit? }) → error, or a promise of one,
 *         onAgentAllowance?({ userId, tier, left, feature }) (a free agent request was taken: the growth funnel),
 *         placeOf?(address, at) → what a day's count for that network address is kept under, or a promise of it
 *           (address-store.mjs: a keyed hash; its bucket when left out),
 *         bills? (when-made.mjs createBills: a request charged only when something was made, opts.whenMade),
 *         now?(), newId() }
 */
export function createMeter({ enabled, io, settings: loadSettings, decide, credentials, onSpend = () => {}, onAgentAllowance = () => {}, makeError = defaultError, placeOf = addressBucket, bills = null, now = Date.now, newId }) {
  // a request charged only when something was made keeps its holds on its bill's entries (when-made.mjs)
  const ioOf = action => action.bill?.io ?? io
  // A request that runs inside another one of the same person (an infographic made in an Ask Slatebox turn) has what the
  // outer one still holds: it is given back first, so the inner one holds and asks for more against what is really left.
  // Until it ends the outer request sends nothing: its ceiling is what it already spent, from before the first write, so
  // nothing it sends meanwhile counts on money that is on its way back.
  async function lend(outer) {
    const unspent = Math.max(0, outer.ceilingMicros - (outer.spentMicros || 0))
    outer.ceilingMicros -= unspent
    outer.lentTo = (outer.lentTo || 0) + 1
    const micros = await lowerHold(ioOf(outer), outer.hold, now(), (outer.waiting ?? []).map(costOf))
    outer.ceilingMicros = outer.hold?.freed ? 0 : outer.ceilingMicros + unspent - micros
    return micros
  }
  // Then the outer request takes back as much as is left, for the calls it may still make, when that covers a usual one.
  async function takeBack(outer, micros) {
    outer.lentTo -= 1
    if (!micros || outer.finished) return
    const leastMicros = Math.min(micros, Math.max(1, outer.estimateMicros || 1))
    const got = await raiseHold(ioOf(outer), outer.hold, { wantMicros: micros, leastMicros, now: now() })
      .catch(error => { console.error('[meter] a hold could not be taken back', error.message); return { micros: 0 } })
    outer.ceilingMicros += got.micros
    // what it still lacks went to the request inside it (context.mjs stopWords)
    outer.lentAway = got.micros < micros
  }
  // Many at one moment would each find the day's limit not reached yet. So the most one may cost is taken on the person's day before it
  // starts, in one step with what came to nothing already, and goes back when it is known what came of it. false: no room now.
  const couldLose = async (action) => {
    const key = `user:${action.userId}:${dayKey(now())}`
    // (never more than what is left while PAYER_MICROS lets one start: alone, one always may)
    const micros = Math.min(action.ceilingMicros, LOSS_MOST_MICROS - PAYER_MICROS)
    if (!await io.incIf('counters', key, { couldLoseMicros: micros }, [{ sum: { givenBackMicros: 1, couldLoseMicros: 1 }, max: LOSS_MOST_MICROS - micros }], now())) return false
    action.couldLose = { key, micros }
    return true
  }
  // Only what is still held there: a stopped server's are cleared (meteor.js sweepStaleHolds), and one that ends after that makes no room.
  const lossKnown = async (action) => {
    const one = action?.couldLose
    if (!one) return
    action.couldLose = null
    await io.incIf('counters', one.key, { couldLoseMicros: -one.micros }, [{ sum: { couldLoseMicros: -1 }, max: -one.micros }], now())
      .catch((error) => console.error('[meter] what a request could lose stays held', error.message))
  }
  const meter = {
    enabled,
    // within: the open request this one runs inside (context.mjs runAIAction)
    async begin({ within = null, ...opts }) {
      if (!within) return meter.start(opts)
      const lent = await lend(within)
      try {
        // inside: one free agent request was taken for the outer one already, so words that count them say it takes two
        return Object.assign(await meter.start({ ...opts, inside: Boolean(within.hold?.agent && within.hold.counted), tries: triesOf(within), paidAround: within.spentMicros > 0 }), { within, lentMicros: lent })
      } catch (error) {
        await takeBack(within, lent)
        throw error
      }
    },
    async start(opts) {
      const settings = await loadSettings()
      const kind = opts.kind || 'ai'
      const estimateMicros = opts.estimateMicros ?? actionEstimateMicros(opts.feature) ?? ESTIMATES.workshop
      const { decision, userId, address = null, paidTeam = null } = await decide({ ...opts, kind, estimateMicros })
      // makeError may be async: meteor.js adds the pay sheet's action for who was refused (refusal-pay.mjs)
      // allowance 'used-up': a free allowance ran out (limit: agent requests or personal, policy.mjs), so the refusal offers the next step
      // (free pictures are paused, and they have nothing else that pays: that is what they read)
      if (!decision.ok && opts.freePaused) throw await makeError(opts.designs ? TOO_MANY_CODE : LIMIT_CODE, opts.freePaused, { userId, ...(opts.designs && { paused: 'designs' }) })
      if (!decision.ok) throw await makeError(decision.code, decision.message, { userId, ...(decision.allowance === 'used-up' && { allowance: 'used-up', limit: decision.limit }) })
      // a design that came to nothing is never charged: past so many that failed, or what all of them may cost in a day (unmade-limit.mjs
      // designsFailed, freeDesignsMicros), no new one starts for who pays nothing; a balance goes on, and a count that can't be read stops nobody
      const brakes = opts.designs === true && (decision.route === 'allowance' || (decision.route === 'free' && decision.pro !== true))
      const lostKey = `user:${userId}:unmade:${dayKey(now())}`
      // (all guests of one place together too, as a new guest starts at nothing; an account is never held by what others there do)
      const lostPlace = brakes && decision.allowance?.tier === 'guest' && address && !isProxyAddress(address) ? await Promise.resolve(placeOf(address, now())).catch(() => null) : null
      const lostMost = settings.nothingMade ?? DEFAULT_NOTHING_MADE, lostOn = async (key) => await Promise.resolve(io.get('counters', key)).catch(() => null) ?? {}
      const mine = brakes ? await lostOn(lostKey) : {}
      const pause = mine.designsFailed >= lostMost.designsFailed ? 'failed' : mine.designsMicros >= lostMost.freeDesignsMicros ? 'unused'
        : lostPlace && (await lostOn(`address:unmade:${lostPlace}:${dayKey(now())}`)).designsMicros >= lostMost.freeDesignsMicrosPerAddress ? 'network' : null
      if (pause) {
        if (decision.route === 'allowance') return meter.start({ ...opts, allowanceTaken: 'person', freePaused: designsPausedWords(pause) })
        if (!((await io.get('wallets', `user:${userId}`))?.balanceMicros > 0)) throw await makeError(TOO_MANY_CODE, designsPausedWords(pause), { userId, paused: 'designs' })
      }
      // what makes nothing is never charged, so past the day's limit of a person's own nothing more of the kind starts
      const mayLose = (decision.route === 'free' || decision.route === 'balance') && (opts.allOrNothing === true || opts.untilShown === true)
      if (mayLose && ((await io.get('counters', `user:${userId}:${dayKey(now())}`))?.givenBackMicros || 0) >= PAYER_MICROS) throw await makeError(TOO_MANY_CODE, tooManyWords(), { userId })
      const action = {
        actionId: newId(), userId, feature: opts.feature, kind, route: decision.route, payer: decision.payer, keyOwner: decision.keyOwner,
        // a request priced whole before it starts (an infographic run, infographics/cost.mjs) may reach its own most,
        // above the feature's ceiling; an attempt that gets no answer is charged one call (perCallMicros), not the whole
        credentials: null, spentMicros: 0, estimateMicros, ceilingMicros: Math.max(actionCeilingMicros(opts.feature), Number.isFinite(opts.ceilingMicros) ? opts.ceilingMicros : 0),
        ...(Number.isFinite(opts.perCallMicros) && opts.perCallMicros > 0 && { perCallMicros: opts.perCallMicros }),
        // a request that keeps every call inside what is set aside for it (call-budget.mjs), so it needs only its usual
        // cost to start (estimateMicros) and takes a smaller hold when that is all there is
        ...(opts.fitsHold === true && { fitsHold: true }),
        // the most it may ever hold, however often it asks for more (raise)
        ...(Number.isFinite(opts.mostMicros) && { mostMicros: opts.mostMicros }),
        countsAsDraft: opts.countsAsDraft !== false, hold: null, finished: false,
        ...(brakes && { brakes, lostPlace }),
        // the team this request may be paid by, whatever it calls inside (paying-team.mjs)
        ...(paidTeam && { paidTeam }),
      }
      const at = now()
      // Takes the request's hold: take(io) → hold. One charged only when something was made (opts.whenMade) opens its bill
      // first, so the hold is written on it; one that made nothing charges nobody (unmade-limit.mjs).
      const takeHold = async (terms, take) => {
        if (!bills || !opts.whenMade) return take(io)
        // on credits or a balance: its most is taken on our own two ceilings too, in the money its hold is in
        const inHold = (micros) => (decision.route === 'balance' ? withMargin(micros, settings.marginPercent) : micros)
        const bill = await bills.open(io, billTerms({ payer: { ...decision.payer, asker: userId }, feature: opts.feature, at, route: decision.route, inside: Boolean(opts.tries), what: opts.whenMade.what ?? null, ...terms }), settings.nothingMade || DEFAULT_NOTHING_MADE, opts.tries, { paid: opts.paidAround === true, mostADay: givenBackMost(settings.absorbed?.dailyMicros), reserve: { mostMicros: inHold(action.ceilingMicros), leastMicros: inHold(estimateMicros) } })
        if (bill.freeOnly) return { ok: false, freePaused: bill.refused }
        if (bill.refused) throw await makeError(LIMIT_CODE, bill.refused, { userId })
        if (bill.reserved < inHold(action.ceilingMicros)) action.ceilingMicros = decision.route === 'balance' ? Math.floor(bill.reserved * 100 / (100 + settings.marginPercent)) : bill.reserved
        try {
          const hold = await take(bill.io)
          if (!hold.ok) await bill.drop()
          else {
            await bill.taken()
            hold.whole = true
            // what it asks for later is taken on them as well, or not given (raiseHold)
            if (bill.ceilings) hold.rows = [...hold.rows, ...bill.ceilings]
            action.bill = bill
            action.keepMs = opts.whenMade.keepMs
            bill.watch(hold)
          }
          return hold
        } catch (error) {
          await bill.drop()
          throw error
        }
      }
      const placeNow = async () => (address && !isProxyAddress(address) ? placeOf(address, at) : null)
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
        const place = await placeNow()
        if (tier !== 'member' && !place) return meter.start({ ...opts, allowanceTaken: 'no-address' })
        const addressKey = place ? agentAddressKey(tier, place, dayKey(at)) : null
        const hold = await takeHold({ place, tier, field: AGENT_FIELD, counted: counts, guestShare: sharesGuestCount(tier), addressKey }, holdIo => holdAgentAllowance(holdIo, {
          tier, perDay, perAddress, counts, joined: opts.joined === true, comesBack: opts.allOrNothing === true || opts.untilShown === true,
          keys: { day: `user:${decision.payer.id}:${dayKey(at)}`, global: `global:${monthKey(at)}`, globalDay: `global:${dayKey(at)}`, ...(addressKey && { address: addressKey }) },
          ceilingMicros: action.ceilingMicros, estimateMicros, globalCap: Math.floor(budget.monthlyMicros * budget.pauseAiAt / 100),
          ...(action.fitsHold && { fits: true, aimMicros: opts.freeHoldMicros }),
          personMicrosPerDay: agentAllowance.personMicrosPerDay, cloudMicrosPerDay: agentAllowance.cloudMicrosPerDay,
          guestCloudMicrosPerDay: agentAllowance.guestCloudMicrosPerDay, guestMicrosPerAddressPerDay: agentAllowance.guestMicrosPerAddressPerDay, now: at,
        }))
        // the stop of free pictures (unmade-limit.mjs freePicturesMicros) holds nobody who pays: a balance goes on
        if (hold.freePaused) return meter.start({ ...opts, allowanceTaken: 'person', freePaused: hold.freePaused })
        if (!hold.ok) return meter.start({ ...opts, allowanceTaken: opts.inside && hold.uses ? 'address-one' : hold.code, ...(hold.shortMicros && { shortMicros: hold.shortMicros }) })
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
        if (guest && !place) return meter.start({ ...opts, allowanceTaken: 'no-address' })
        // A guest's start page use also counts in what all guests may cost Cloud a day (the free agent allowance's
        // guestCloudMicrosPerDay), so guests from many networks never pass it (allowance.mjs holdAllowance).
        const guestCloud = guest ? (settings.agentAllowance || DEFAULT_AGENT_ALLOWANCE).guestCloudMicrosPerDay : null
        const hold = await holdAllowance(io, {
          feature: decision.allowance.feature, of: opts.sameUse ?? null, perDay: decision.allowance.perDay, peoplePerAddress: peoplePerAddressOf(settings), ...(guest && { perAddress: decision.allowance.perAddress, guestCloudMicrosPerDay: guestCloud }),
          keys: { day: `user:${decision.payer.id}:${dayKey(at)}`, global: `global:${monthKey(at)}`, ...(place && { address: `address:${guest ? 'guest:' : ''}${place}:${dayKey(at)}` }), ...(guest && { globalDay: `global:${dayKey(at)}` }) },
          ceilingMicros: action.ceilingMicros, estimateMicros, globalCap: Math.floor(budget.monthlyMicros * budget.pauseAiAt / 100), now: at,
        })
        if (!hold.ok) return meter.start({ ...opts, allowanceTaken: hold.code })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
      } else if (decision.route === 'free') {
        // The guest route (policy.mjs) has its own daily count, per person and per address.
        const place = decision.guest && addressBucket(address) ? await placeOf(address, at) : null
        const pooled = decision.pool && { monthCounter: poolMonthKey(decision.pool.id, at) }
        const draft = kind === 'ai' && opts.countsAsDraft !== false
        const hold = await takeHold({ place: await placeNow(), ...pooled, draft, pro: decision.pro === true }, holdIo => holdFree(holdIo, {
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
          ...pooled,
          // Pro credits are bounded by the person's own caps, not the shared budget (policy.mjs)
          enforceGlobal: decision.pro !== true,
        }))
        if (!hold.ok) throw await makeError(hold.code, messageFor(hold.code, decision, settings), { userId })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.holdMicros)
      } else if (decision.route === 'balance') {
        const hold = await takeHold({ place: await placeNow() }, holdIo => holdWallet(holdIo, {
          walletId: `${decision.payer.type}:${decision.payer.id}`, estimateMicros, ceilingMicros: action.ceilingMicros, marginPercent: settings.marginPercent, now: at,
        }))
        if (!hold.ok) throw await makeError(hold.code, messageFor(hold.code, null, settings), { userId, wallet: decision.payer.type === 'org' ? 'team' : 'me' })
        action.hold = hold
        action.ceilingMicros = Math.min(action.ceilingMicros, hold.ceilingMicros)
      }
      if (mayLose && !action.bill && !await couldLose(action)) {
        await releaseHold(io, action.hold, { ok: false }, now())
        throw await makeError(MANY_RUNNING_CODE, manyRunningWords(), { userId })
      }
      return action
    },
    /** A design of theirs could not be made, through no doing of theirs (context.mjs settleCharges): it counts towards the pause, once, if an agent answered for it. */
    async designFailed(action) {
      if (!action.brakes || !(action.lostMicros > 0)) return
      await io.inc(`user:${action.userId}:unmade:${dayKey(now())}`, { designsFailed: 1 }).catch((error) => console.error('[meter] a design that failed could not be counted', error.message))
    },
    async record(action, entry) {
      const settings = await loadSettings()
      const at = now()
      const kind = entry.kind || 'ai'
      const costMicros = entry.costMicros ?? aiCostMicros({ model: entry.model, usage: entry.usage, connection: entry.connection ?? null, provider: entry.provider ?? null }).costMicros
      // an errored attempt (entry.absorbed, context.mjs) is Slatebox's cost, never the person's; an own key's stays theirs
      const absorbed = entry.absorbed === true && action.route !== 'byok'
      const route = absorbed ? 'absorbed' : action.route
      const use = {
        ref: entry.ref, payer: action.payer, actorId: action.userId, kind, route, feature: action.feature,
        model: entry.model, units: entry.usage?.totalTokens ?? 1, costMicros, now: at, settings,
        ...(absorbed && { absorbedFrom: action.route, unmade: entry.unmade === true }),
      }
      // charged before what it is for is there: noted as open (open-charges.mjs), and closed by delivered()
      const paid = route === 'free' || route === 'balance'
      const open = paid && !action.bill && entry.sure !== true && io.closeCharges && (entry.open || action.whole || action.untilShown) ? entry.open ?? { by: action.actionId, what: action.makes ?? null } : null
      let out
      if (absorbed) action.bill?.unanswered()
      // it is over and came to nothing (context.mjs settleCharges): what the brake above adds up
      const lost = absorbed && action.brakes && action.unpaid
      if (action.bill && !absorbed) {
        // added up on its bill; nobody is charged until it is known whether something was made
        const { event, amounts } = meterEvent(use)
        takeFromHold(action.hold, amounts)
        out = { duplicate: !await action.bill.record(event, amounts, action.hold) }
      } else out = await recordUsage(io, { ...use, hold: action.hold, ...(open && { open: { by: open.by, what: open.what ?? null } }) })
      // its server was frozen so long that its hold was given back (hold-leases.mjs): nothing more is sent for it
      if (action.hold?.freed) action.ceilingMicros = 0
      if (out.duplicate) return { costMicros: 0, absorbed }
      if (open) (open.list ?? (action.opened ??= [])).push({ ref: entry.ref, rows: rowsOf({ route, payerType: action.payer.type, payerId: action.payer.id, month: monthKey(at), day: dayKey(at) }, action.hold?.keys) })
      await onSpend({ costMicros, route, kind, now: at })
      if (lost) action.lostMicros = (action.lostMicros || 0) + costMicros
      if (lost && costMicros > 0) for (const whose of [`user:${action.userId}:unmade`, action.lostPlace && `address:unmade:${action.lostPlace}`].filter(Boolean)) {
        await io.inc(`${whose}:${dayKey(at)}`, { designsMicros: costMicros }).catch((error) => console.error('[meter] a design that came to nothing could not be counted', error.message))
      }
      if (!absorbed && !action.bill) (action.refs ??= []).push({ ref: entry.ref, costMicros })
      return { costMicros, absorbed }
    },
    // More for a running request, before it stops for want of money: what is really left, under every cap (holds.mjs
    // raiseHold), and never past its own most. It keeps a small request's worth free for the person's next message unless
    // it needs that too. → { micros } added, and with none short: 'run' (its own most), 'left', 'busy', 'crowded' or
    // 'waiting' (their own infographics planned and not used hold it: waiting-plans.mjs; on the free allowance what those cost is spent)
    async raise(action, { wantMicros, leastMicros }) {
      if (action.finished || action.route === 'byok') return { micros: 0, short: 'left' }
      const room = (action.mostMicros ?? Infinity) - action.ceilingMicros
      if (room < Math.max(1, leastMicros)) return { micros: 0, short: 'run' }
      let missing = Infinity
      const raised = await raiseHold(ioOf(action), action.hold, {
        wantMicros: Math.min(wantMicros, room), leastMicros, spareMicros: SMALL_REQUEST_MICROS, now: now(), onShort: (micros) => { missing = micros },
      })
      action.ceilingMicros += raised.micros
      const terms = action.bill?.terms
      if (raised.short === 'busy' && terms) {
        const plans = await bills.waitingOf(action.userId).catch(() => [])
        if (heldByPlans(plans, terms) >= missing) return { micros: 0, short: terms.route === 'allowance' ? 'left' : 'waiting' }
      }
      return raised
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
    // Something of the running request is there for the person: its use of the day stays taken when its server stops (hold-leases.mjs).
    async useStays(action) {
      if (action?.hold?.agent) await io.leases?.useStays(action.hold)
    },
    // Whether today's failed attempts reached their ceiling (absorbed.mjs): then req.js makes one attempt only.
    async absorbedCapReached() {
      const settings = await loadSettings()
      const day = await io.get('counters', `global:${dayKey(now())}`)
      return absorbedCapReached({ absorbedMicros: day?.absorbedMicros || 0, dailyMicros: settings.absorbed?.dailyMicros ?? DEFAULT_ABSORBED.dailyMicros })
    },
    // What these charges were for is there: they stay (open-charges.mjs). When that can't be written this server tries again, and after
    // it the call tick looks for itself.
    async delivered(charges) {
      if (!charges.length || !io.closeCharges) return
      const rows = [...new Map(charges.flatMap((one) => one.rows).map((row) => [row.join(), row])).values()]
      const close = () => io.closeCharges(charges.map(({ ref }) => ref), rows)
      const again = (n) => (error) => {
        if (n >= REFUND_WAITS_MS.length) { console.error('[meter] charges could not be closed: the call tick looks whether what they were for is there', error.message); return }
        io.later?.(() => close().catch(again(n + 1)), REFUND_WAITS_MS[n])
      }
      await close().catch(again(0))
    },
    // A drawing that made nothing: its charges, and those of the call that opened it, become Slatebox's (nothing-made.mjs).
    async giveBack({ action = null, opening = null }) {
      const settings = await loadSettings()
      const costMicros = await giveBackDrawing(io, { action, opening, now: now(), dailyMicros: settings.absorbed?.dailyMicros })
      if (action?.finished) await lossKnown(action)
      if (costMicros) await onSpend({ costMicros: 0, route: 'absorbed', kind: 'ai', now: now() })
      return costMicros
    },
    // A request that made nothing, its charges still waiting (context.mjs allOrNothing): Slatebox takes its cost over.
    takeLoss: (action, costMicros) => takeLoss(io, { userId: action.userId, costMicros, now: now() }),
    // A second try inside a request whose charges wait (context.mjs secondTry): whether it may begin, and what it took after all.
    takeTry: (action, costMicros) => takeTry(io, { userId: action.userId, costMicros, now: now() }),
    tryCost: (action, moreMicros) => tryCost(io, { userId: action.userId, moreMicros, now: now() }),
    // Before Slatebox asks once more by itself: the first try goes back (nothing-made.mjs). → whether it may ask.
    async giveBackTry(action) {
      const settings = await loadSettings()
      return giveBackTry(io, { action, now: now(), dailyMicros: settings.absorbed?.dailyMicros })
    },
    async finish(action, { ok }) {
      action.finished = true
      if (action.bill) {
        // made something the person may still use (a plan): it holds what it cost until that lands on a slate; else nobody
        // is charged. One that cannot be written now is settled by the call tick, as nothing made.
        action.hold.released = true
        await (ok ? action.bill.park(action.keepMs, { ownServed: action.hold.ownServed === true }) : action.bill.settle(false))
          .catch(error => console.error('[meter] a bill could not be closed', error.message))
      } else await releaseHold(io, action.hold, { ok }, now())
      // (a drawing that made nothing: only once that is counted, giveBack)
      if (action.emptyDrawing !== true) await lossKnown(action)
      if (action.within) await takeBack(action.within, action.lentMicros)
    },
  }
  return meter
}
