// The running AI action: who pays, by which route, and how much this request has spent.
// Every paid AI path runs inside runAIAction. req.js refuses to send anything when the
// meter is on and no action is running, so a new code path cannot spend uncounted.
import { AsyncLocalStorage } from 'node:async_hooks'
import { ownKeyCovers } from './policy.mjs'
import { aiCostMicros } from './prices.mjs'

export const UNMETERED_MESSAGE = 'This AI request is not counted, so it was not sent.'
export const CEILING_MESSAGE = 'This request grew too large. Try a shorter brief.'
// A request paid by the free agent allowance stops at its share of the day (agent-allowance.mjs holdShare).
export const AGENT_SHARE_MESSAGE = 'This request grew larger than one free agent request allows. Try a shorter brief.'

const storage = new AsyncLocalStorage()
let meter = null

// meter: { enabled(): boolean, begin(opts): Promise<action>, record(action, entry): Promise<{ costMicros }>,
//          finish(action, { ok }): Promise<void> }. The Meteor glue installs it at startup.
export function installMeter(implementation) {
  meter = implementation || null
}

export function meterOn() {
  return Boolean(meter?.enabled())
}

/** The installed meter (begin, record, finish), for a use metered by the minute outside runAIAction (server/voice). */
export const installedMeter = () => meter

export function currentAIAction() {
  return storage.getStore() ?? null
}

// The longest a request's hold waits for work it started and did not wait for.
export const DETACHED_LIMIT_MS = 5 * 60_000

// Work a request starts without waiting for it (the conversation pipeline behind openai.chat,
// its timed rerun) keeps the request open: its hold stays set until that work ends.
export function keepActionOpen(promise) {
  const action = currentAIAction()
  if (!action || !action.pending) return promise
  const tracked = Promise.resolve(promise).then(() => {}, () => {})
  action.pending.add(tracked)
  tracked.then(() => action.pending.delete(tracked))
  return promise
}

async function detachedDone(action) {
  const deadline = Date.now() + DETACHED_LIMIT_MS
  while (action.pending.size && Date.now() < deadline) {
    let timer
    await Promise.race([Promise.all([...action.pending]), new Promise(resolve => { timer = setTimeout(resolve, deadline - Date.now()); timer.unref?.() })])
    clearTimeout(timer)
  }
}

const outgrows = (running, opts) => Number.isFinite(opts.ceilingMicros) && opts.ceilingMicros > 0 && running.route !== 'byok'
  && (running.ceilingMicros ?? 0) - (running.spentMicros || 0) < opts.ceilingMicros

// Errors that carry words the agent wrote (a board chat's "There is no card called …"): the person was answered, so the
// request counts though it threw. Without this, a question whose answer is put in a card's name came free.
const answers = new WeakSet()
export function showsAnswer(error) {
  answers.add(error)
  return error
}

// opts: { feature, estimateMicros?, kind? ('ai' | 'imageSearch' | 'imageGeneration'), countsAsDraft?,
//         ceilingMicros? (a request priced whole may reach this, above its feature's ceiling), perCallMicros? (what an
//         unanswered attempt is charged, for a request of many calls), allOrNothing?,
//         apart? }
// allOrNothing: fn gives its whole result or throws, with nothing shown, saved or sent to the person before it returns (a
// board draft, a board chat's turn, an infographic's plan, its picture). Then a throw made nothing, and on the free agent
// allowance the request's use goes back when it ends (once: holds.mjs releaseHold), whatever it spent. What it spent still
// counts on the person's day and Cloud's. An error that says the agent's own words is an answer (showsAnswer): its use is
// kept. Never set it on a request that shows its work as it goes. A request that joins a
// running one is part of that one, which decides for itself.
// apart: someone else pays for this part (a picture in a chat turn, when an own key covers only one of the two): a request
// of its own inside the running one, which the meter routes like any other, so each payer is charged for their part only.
export async function runAIAction(opts, fn) {
  if (!meterOn()) return fn(null)
  const running = currentAIAction()
  // A nested entry point (nativeCanvas.preview → workshops.draft) belongs to the outer action, unless it was priced
  // whole (ceilingMicros: an infographic made in a conversation turn) and what the outer action may still spend cannot
  // cover it: then it is a request of its own, with its own hold (refused up front when that cannot be had), so it never
  // stops half-done at the outer request's ceiling.
  if (running && !running.finished && opts.apart !== true && !outgrows(running, opts)) return fn(running)
  const action = await meter.begin(opts)
  action.pending = new Set()
  let ok = false
  try {
    const result = await storage.run(action, () => fn(action))
    ok = true
    return result
  } catch (error) {
    if (opts.allOrNothing === true && action.hold?.agent && !answers.has(error)) action.hold.nothingMade = true
    throw error
  } finally {
    if (action.pending.size) {
      const outcome = ok
      detachedDone(action).then(() => meter.finish(action, { ok: outcome })).catch(error => console.error('AI meter could not close a request', error.message))
    } else {
      await meter.finish(action, { ok })
    }
  }
}

// The running request turned out to be an agent request (routing a conversation message chose an edit):
// on the free agent allowance it takes one of today's uses now (meter-core.mjs countAgentUse).
// true: counted, or nothing to count; false: none is left today, so the edit is not made.
export async function countAgentRequest() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || typeof meter.countAgentUse !== 'function') return true
  return meter.countAgentUse(action)
}

// The running request gave the person nothing (an Ask Slatebox drawing the agent could not turn into a change): on the
// free agent allowance its use is given back when it ends, even though it spent (agent-allowance.mjs
// releaseAgentAllowance). What it cost still counts on the person's day (personMicrosPerDay), so asks that keep
// failing are still bounded by the day's spend cap.
export function markNothingMade() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || !action.hold?.agent) return false
  action.hold.nothingMade = true
  return true
}

// Called by req.js before it resolves a key or builds a request. A request whose action has
// already ended is not counted, so it is refused too.
export function aiRequestGate() {
  if (!meterOn()) return null
  const action = currentAIAction()
  if (action && !action.finished) return null
  return { abort: true, abortMessage: UNMETERED_MESSAGE, fallbackBlocked: true, unmetered: true }
}

// Called by req.js after each AIAudit row that carries token usage: every retry, shape
// retry and fallback costs money. entry: { ref (AIAudit id), provider, model, usage, absorbed? }.
// absorbed: an attempt that failed after it was sent (a timeout, a dropped connection, a 5xx). Slatebox
// pays what the provider may have billed (the usage it reported, else the feature's estimate: one call's,
// for a request priced call by call) and the person is charged nothing: it is recorded on the 'absorbed'
// route (record.mjs) and counts toward neither their allowance nor the request's ceiling.
export async function chargeProviderCall(entry) {
  const action = currentAIAction()
  if (!meterOn() || !action) return { stop: false }
  if (action.finished) return { stop: true, abortMessage: UNMETERED_MESSAGE }
  const priced = entry.usage ? { ...entry } : { ...entry, costMicros: action.perCallMicros || action.estimateMicros || 5000 }
  // it was over with nothing to show (settleCharges(false)) while this call was still on its way: our own cost as well
  if (action.unpaid) priced.absorbed = true
  // nothing to show for it yet (holdCharges): what it cost waits, and still counts toward the request's ceiling
  if (action.waiting && priced.absorbed !== true) {
    action.waiting.push(priced)
    action.spentMicros = (action.spentMicros || 0) + (priced.costMicros ?? aiCostMicros({ model: priced.model, usage: priced.usage, connection: priced.connection ?? null, provider: priced.provider ?? null }).costMicros)
    return action.spentMicros >= action.ceilingMicros ? { stop: true, abortMessage: action.agentShare ? AGENT_SHARE_MESSAGE : CEILING_MESSAGE } : { stop: false }
  }
  const { costMicros = 0, absorbed = false } = await meter.record(action, priced)
  if (absorbed) return { stop: false }
  action.spentMicros = (action.spentMicros || 0) + costMicros
  // An own key has no ceiling: the person pays their provider.
  if (action.route !== 'byok' && action.spentMicros >= action.ceilingMicros) {
    return { stop: true, abortMessage: action.agentShare ? AGENT_SHARE_MESSAGE : CEILING_MESSAGE }
  }
  return { stop: false }
}

// Whether the running request has spent all one request may (its ceiling): a caller that would ask a model again stops
// instead. Never with an own key, which has no ceiling. stoppedAtCeiling: whether req.js's answer says it was stopped so.
export function requestSpentUp() {
  const action = currentAIAction()
  return Boolean(meterOn() && action && action.route !== 'byok' && (action.spentMicros || 0) >= action.ceilingMicros)
}
/** What the running request has cost so far, in millionths of a dollar, retries included. Null with no meter. */
export const requestSpent = () => (meterOn() && currentAIAction() ? currentAIAction().spentMicros || 0 : null)
export const stoppedAtCeiling = (response) => Boolean(response?.abort && [CEILING_MESSAGE, AGENT_SHARE_MESSAGE].includes(response.abortMessage))

/**
 * The running request's calls are not charged yet: it has nothing to show the person. settleCharges(true), when the first
 * whole thing is shown, charges them all and every later one as it comes; settleCharges(false), at the end of one that
 * never had anything, records them, and any still on its way, as Slatebox's own cost ('absorbed', as a failed attempt is),
 * so the person pays nothing. It ends the request's holding for good: never call it where something may still be shown.
 * A server that stops before either charges nobody. Never on an own key: the provider has charged its owner already.
 * → whether they are held.
 */
export function holdCharges() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || action.route === 'byok') return false
  action.waiting ??= []
  return true
}
export async function settleCharges(made) {
  const action = currentAIAction()
  const waiting = action?.waiting
  if (!waiting) return
  action.waiting = null
  if (!made) action.unpaid = true
  if (!made && action.hold?.agent) action.hold.nothingMade = true
  for (const entry of waiting) {
    try {
      await meter.record(action, made ? entry : { ...entry, absorbed: true })
    } catch (error) {
      console.error('AI meter could not record a call', error.message) // eslint-disable-line no-console
    }
  }
}

// Whether today's absorbed spend reached its ceiling (absorbed.mjs): req.js then makes one attempt only, with no
// retry, hedge or fallback. False with no meter, or when it cannot be read (the request is never stopped for it).
export async function absorbedCapReached() {
  if (!meterOn() || typeof meter?.absorbedCapReached !== 'function') return false
  try {
    return await meter.absorbedCapReached()
  } catch {
    return false
  }
}

// Whether a counted use takes Slatebox Pro or a balance on this server, for words that say so before anybody signs in: no with no
// meter and where everybody signed in has an amount (self-host). Yes when it cannot be read: nobody is promised what they may not get.
export async function proNeededHere() {
  if (!meterOn() || typeof meter?.needsPro !== 'function') return false
  try {
    return await meter.needsPro() === true
  } catch {
    return true
  }
}

const FIXED_FEATURE = { imageSearch: 'image-search', imageGeneration: 'image-generation' }

const countedAlone = (action, kind) => (action.route === 'byok' && !ownKeyCovers(kind)) || action.route === 'allowance'
const fixedUse = (action, { kind, costMicros }) => ({ feature: FIXED_FEATURE[kind] || action.feature, kind, userId: action.userId, estimateMicros: costMicros, countsAsDraft: false })

// Whether the running request may make such a use now: asked before the agent is told it can. Nothing is charged or counted.
export async function fixedUseOpen(entry) {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || !countedAlone(action, entry.kind)) return true
  try {
    await meter.finish(await meter.begin(fixedUse(action, entry)), { ok: false })
    return true
  } catch {
    return false
  }
}

// A use with a fixed price (an image search, a generated image), charged only when it gave something.
// entry: { ref, kind: 'imageSearch' | 'imageGeneration', costMicros, model? }; make() → what it gave; usable(made):
// whether that is something. It throws, or gives nothing usable: the person is charged nothing, and Slatebox carries what the
// provider may bill (the absorbed route), unless the error, or what it gave, says it billed nothing (billed === false).
// Slatebox's own Google and Stability keys pay for these, so inside a request paid by an own
// AI key (or by the personalization allowance) they are counted as a separate use: the included
// amount (Pro credits), then the balance.
export async function chargeMade(entry, make, { usable = Boolean } = {}) {
  if (!meterOn()) return make()
  const action = currentAIAction()
  if (!action || action.finished) throw Object.assign(new Error(UNMETERED_MESSAGE), { error: 'unmetered' })
  // The personalization allowance pays for the agent's own turns only: a fixed-price use inside one
  // is counted on its own too.
  // and has its money set aside before anything is sent.
  const own = countedAlone(action, entry.kind)
  const use = own ? await meter.begin(fixedUse(action, entry)) : action
  let ok = false
  try {
    let made, failed = null
    try { made = await make(use) } catch (error) { failed = error }
    if (!failed && usable(made)) {
      const { costMicros = 0 } = await meter.record(use, entry)
      use.spentMicros = (use.spentMicros || 0) + costMicros
      ok = true
    } else if ((failed ?? made)?.billed !== false) await meter.record(use, { ...entry, absorbed: true })
    if (failed) throw failed
    return made
  } finally {
    if (own) await meter.finish(use, { ok })
  }
}

/** A use with a fixed price that is there already. */
export async function chargeFixed(entry) {
  if (!meterOn()) return { charged: false }
  const own = await chargeMade(entry, (use) => ({ route: use === currentAIAction() ? null : use.route }))
  return { charged: true, ...(own.route && { route: own.route }) }
}

// The server chooses the model from the feature's configuration. What a browser asks for is ignored.
export function pinnedEngine(featureConfig) {
  return featureConfig?.engine
}
