// The running AI action: who pays, by which route, and how much this request has spent.
// Every paid AI path runs inside runAIAction. req.js refuses to send anything when the
// meter is on and no action is running, so a new code path cannot spend uncounted.
import { ANSWER_LOST } from '../../imports/api/common/chat-words.mjs'
import { randomUUID } from 'node:crypto'
import { AsyncLocalStorage } from 'node:async_hooks'
import { wasStopped } from '../common/stopped-ask.mjs'
import { ownKeyCovers } from './policy.mjs'
import { aiCostMicros } from './prices.mjs'
import { chargesPerson } from './when-made.mjs'
import { billIn, notCharged } from './not-charged.mjs'

export const UNMETERED_MESSAGE = 'This AI request is not counted, so it was not sent.'
export const CEILING_MESSAGE = 'This request grew too large. Try a shorter brief.'
// A request paid by the free agent allowance stops at its share of the day (agent-allowance.mjs holdShare).
export const AGENT_SHARE_MESSAGE = 'This request grew larger than one free agent request allows. Try a shorter brief.'
// A request whose money went to another one inside it (an infographic made in an Ask Slatebox turn: meter-core.mjs lend)
// did not grow at all, and a shorter brief would not help.
export const LENT_MESSAGE = 'Another part of this request is still running, so the agent stopped here. Try again when it is done.'
export const LENT_AWAY_MESSAGE = 'Another part of this request used the rest of the agent use set aside for it, so the agent stopped here. Try again for the rest.'
/** Why a request may send nothing more, in words for the person. */
export const stopWords = (action) => (action?.lentTo > 0 ? LENT_MESSAGE : action?.lentAway ? LENT_AWAY_MESSAGE : action?.agentShare ? AGENT_SHARE_MESSAGE : CEILING_MESSAGE)

const storage = new AsyncLocalStorage()
let meter = null

// meter: { enabled(): boolean, begin(opts): Promise<action>, record(action, entry): Promise<{ costMicros }>,
//          raise?(action, { wantMicros, leastMicros }): Promise<{ micros, short? }>, finish(action, { ok }): Promise<void> }. The Meteor glue installs it at startup.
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

/**
 * What the infographics of one request of the person have come to so far (when-made.mjs open), kept on the outermost
 * request: { n, failed, refused, ask, unmade }. n: those that failed or are running; failed: whether there is a failure the
 * next one takes the place of; refused: the bills of the plans that were refused and may be planned again; ask, unmade: what
 * its failure is counted as, and on which rows.
 */
export function triesOf(action) {
  let outermost = action
  while (outermost.within) outermost = outermost.within
  outermost.tries ??= { n: 0, failed: false, refused: [] }
  return outermost.tries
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
//         unanswered attempt is charged, for a request of many calls), fitsHold?, freeHoldMicros?, mostMicros?, allOrNothing?,
//         untilShown?, apart?, sameUse?, designs? (what comes to nothing is never charged, and brakes the next: meter-core.mjs start) }
// fitsHold: fn keeps every call inside what the action holds (call-budget.mjs), so estimateMicros is only what must be
// left to start and the hold is ceilingMicros or whatever is left. freeHoldMicros: what it sets aside on the free agent
// allowance, instead of ceilingMicros. Before it stops for want of money it asks for more (raiseAction), up to mostMicros.
// allOrNothing: fn gives its whole result or throws, with nothing shown, saved or sent to the person before it returns (a
// board draft, a board chat's turn). Its charges wait, as holdCharges makes them, and are charged when it returns. When it
// throws, answers with an abort, or says so itself (markNothingMade), it made nothing: the person pays nothing, what it
// cost is Slatebox's, and the error or the abort says so (notCharged). That holds for everybody, always (nothing-made.mjs
// takeLoss); who has had very much of it in a day starts no more of them until the next (meter-core.mjs start). On an allowance, which Slatebox pays, only its use
// goes back (once: holds.mjs releaseHold); what it spent still counts on the person's day and Cloud's. An error that says
// the agent's own words is an answer (showsAnswer): it is charged. A request that makes several things, one after another,
// says when each is there (partMade): those are charged, and only what came to nothing after them is not.
// Never set it on a request that shows its work as it goes: untilShown is for those. Its calls are charged as they are
// answered; only its free request of the day comes back when its server stops before anything of it was there (workShown). A request that joins a running one is part of that one, which
// decides for itself.
// apart: someone else pays for this part (a picture in a chat turn, when an own key covers only one of the two): a request
// of its own inside the running one, which the meter routes like any other, so each payer is charged for their part only.
// sameUse: a plain name of the thing being made ('talk-<slate>'), for a request a daily allowance of uses pays (allowance.mjs): asked for
// again the same day because it stopped part way, it is the same use. Whoever names it sees to it that a whole one is not asked for again.
// whenMade: { keepMs, what? }: the person is charged only when what fn made is put on a slate (when-made.mjs): never when it
// throws, and never when nobody used its result within keepMs. Whoever puts it there settles its bill (currentAIAction().bill).
// what: the text it is made from, as a hash (unmade-limit.mjs pausedFor).
// makes: { kind, ... }: what comes of it is saved after it has ended (a presentation), by whoever started it, who says when it is there
// (delivered) or that it came to nothing (giveBackRequest). Until then its charges are noted as open (open-charges.mjs), so that they
// come back when the server stops in between; kind says how to look whether it is there after all.
// It is always a request of its own, with its own bill. Where it would have joined a running one that took a free request or
// draft, it takes no further one (joined).
export async function runAIAction(opts, fn) {
  if (!meterOn()) return fn(null)
  const running = currentAIAction()
  // A nested entry point (nativeCanvas.preview → workshops.draft) belongs to the outer action, unless it was priced
  // whole (ceilingMicros: an infographic made in a conversation turn) and what the outer action may still spend cannot
  // cover it: then it is a request of its own, with its own hold (refused up front when that cannot be had), so it never
  // stops half-done at the outer request's ceiling.
  if (running && !running.finished && opts.apart !== true && !outgrows(running, opts)) {
    if (!opts.whenMade || !chargesPerson(running)) return fn(running)
    const left = Math.max(1, (running.ceilingMicros ?? 0) - (running.spentMicros || 0))
    // (a running one on a balance took no free one: this one is asked about them like any other, so once they are used up the balance pays)
    opts = { ...opts, ...(running.route !== 'balance' && { countsAsDraft: false, joined: true }), estimateMicros: Math.min(opts.estimateMicros ?? left, left) }
  }
  // within: the open request this one runs inside. What it still holds goes to this one while it runs (meter-core.mjs lend),
  // unless someone else pays for this one (apart).
  const action = await meter.begin(running && !running.finished && opts.apart !== true ? { ...opts, within: running } : opts)
  action.pending = new Set()
  // (inside another request of theirs, which is charged for itself, its words would be about the wrong one)
  const alone = !running || running.finished
  const whole = opts.allOrNothing === true && !action.bill
  if (whole) action.whole = true
  if (opts.untilShown === true) action.untilShown = true
  if (opts.makes) action.makes = opts.makes
  if (whole && PAID.has(action.route)) action.waiting ??= []
  let ok = false
  try {
    const result = await storage.run(action, () => (alone ? answeredUnlessLeft(action, fn) : fn(action)))
    if (whole && (result?.abort || action.nothing)) return said(result, await endWhole(action, false), alone && !action.asks)
    if (whole) await endWhole(action, true)
    // (its answer is what it was for: its charges are closed right before that is handed over)
    action.answered = whole
    // (it says itself that the person got nothing: it ends as one that failed does)
    ok = action.nothing !== true
    if (ok && whole) ended.getStore()?.push(action)
    return result
  } catch (error) {
    if (whole) saidIn(error, await endWhole(action, answers.has(error)), alone && !action.asks)
    action.answered = whole && answers.has(error)
    throw error
  } finally {
    if (action.pending.size) {
      const outcome = ok
      action.closing = detachedDone(action).then(() => close(action, outcome)).catch(error => console.error('AI meter could not close a request', error.message))
    } else {
      await close(action, ok)
    }
    if (action.answered && !action.makes) await delivered(action)
  }
}

// The routes whose calls cost the person something of their own.
const PAID = new Set(['free', 'balance'])

// A whole request is over (allOrNothing). made: something came of it. → the words that say it cost the person nothing, where
// that is so and it would have cost them something, else ''
async function endWhole(action, made) {
  const waiting = action.waiting ?? []
  if (made) {
    await tryKnown(action, waiting.filter((entry) => entry.again))
    await settle(action, true)
    return ''
  }
  const costMicros = waiting.reduce((sum, entry) => sum + costOf(entry), 0)
  // what the agent allowance spent stays on the person's day, which bounds asks that keep failing; the others' is counted here
  const counted = PAID.has(action.route) ? costMicros : action.route === 'allowance' && !action.hold?.agent ? action.spentMicros || 0 : 0
  // (never charged instead, whatever the day's totals say or when they can't be written)
  // (a second try of it is counted already: only the rest is)
  if (action.tried !== undefined) await tryKnown(action, waiting)
  else if (counted) await meter.takeLoss?.(action, counted)?.catch?.((error) => console.error('[meter] a loss could not be counted', error.message))
  await settle(action, false)
  if (action.hold && action.route === 'allowance' && !action.partMade) action.hold.nothingMade = true
  // (no words where nobody would have been charged: nothing was asked of a model yet, their own key, a plan's own feature,
  // staff, a use that was never taken)
  if (action.partMade || !action.sent || (action.route === 'allowance' && action.hold?.agent && !action.hold.counted)) return ''
  return action.hold?.ownServed ? '' : notCharged({ route: action.route })
}
// The second try (secondTry) was counted as costly as the first: what is ours of this request is known now.
async function tryKnown(action, ours) {
  if (action.tried === undefined) return
  const moreMicros = ours.reduce((sum, entry) => sum + costOf(entry), 0) - action.tried
  action.tried += moreMicros
  if (moreMicros) await meter.tryCost?.(action, moreMicros)?.catch?.((error) => console.error('[meter] a second try could not be counted', error.message))
}
// What the person reads of a request that made nothing: the answer's or the error's own words, then that it cost nothing.
// (not where the answer to saving an infographic was lost: it may be there, and then it was charged)
const adding = (words, free) => (free && typeof words === 'string' && words && !billIn(words) && !ANSWER_LOST.test(words) ? `${words.trim().replace(/([^.!?…])$/, '$1.')} ${free}` : words)
const said = (result, free, alone) => {
  const words = free && alone && result ? ['abortMessage', 'say', 'reply'].find((name) => typeof result[name] === 'string' && result[name]) : null
  return words ? { ...result, [words]: adding(result[words], free) } : result
}
function saidIn(error, free, alone) {
  if (!free || !alone || !error || typeof error !== 'object') return
  // (an error of ours that says nothing to a person is given its words by whoever catches it: chargedNothing)
  uncharged.set(error, free)
  try {
    // (a reason with no space in it is a code its catcher tells the causes apart by, not words: exec-chat.mjs ChatUnavailable. It stays as it
    // is, and what it cost stands beside it for the words made from it: chat-words.mjs chatUnavailableWords)
    if (typeof error.reason === 'string' && !/\s/.test(error.reason.trim())) {
      error.nothingCharged = free
      if ((error.said === true || error.code) && error.message) error.message = adding(error.message, free)
    } else if (typeof error.reason === 'string') {
      const reason = adding(error.reason, free)
      if (error.message) error.message = error.message.replace(error.reason, reason)
      error.reason = reason
    } else if (typeof error.code === 'string' && error.code && error.message) error.message = adding(error.message, free)
  } catch { /* an error nobody may write on keeps its words */ }
}
const uncharged = new WeakMap()
/** That a request that failed with this error cost the person nothing, in words, or '' (allOrNothing). */
export const chargedNothing = (error) => (error && typeof error === 'object' && uncharged.get(error)) || ''

/** A whole request (allOrNothing) that makes several things has made one: what it took so far is charged, and the rest waits again. */
export async function partMade() {
  const action = currentAIAction()
  if (!meterOn() || !action?.whole || action.finished) return
  action.partMade = true
  await workShown()
  if (!action.waiting) return
  await settle(action, true, { sure: true })
  action.waiting = []
}

/**
 * What a request was for is there, and the person has it: its charges stay (open-charges.mjs). one: the request (its action), or what
 * runSearches gave its fn. Never after it was given back.
 */
export async function delivered(one) {
  if (!meterOn() || !one || one.gone || !one.opened?.length || typeof meter.delivered !== 'function') return
  await meter.delivered(one.opened.splice(0)).catch(error => console.error('AI meter could not close charges', error.message)) // eslint-disable-line no-console
}

/** What the running request makes, known only now (opts.makes): said before its first charge. */
export function nowMaking(makes) {
  const action = currentAIAction()
  if (meterOn() && action && !action.finished) action.makes = makes
}

/**
 * What is saved of the running request carries its name, and that of the call that opened it, so that both are known to be there when
 * its server stops: spread it into the row.
 */
export function paidStamp() {
  const action = meterOn() ? currentAIAction() : null
  return action ? { paidBy: action.actionId, ...(action.openedBy && { openedBy: action.openedBy }) } : {}
}

/** Something the running request makes is saved (one that shows its work as it goes). */
export function workSaved() {
  const action = currentAIAction()
  if (action && !action.finished) action.saved = true
}

/** Something the running request made is there for the person: the free request it took stays taken, even when this server stops. */
export async function workShown() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || action.shown) return
  action.shown = true
  await meter.useStays?.(action)?.catch(error => console.error('AI meter could not note that a request showed its work', error.message)) // eslint-disable-line no-console
}

/**
 * A request that had ended well, and then what it made could not be saved (a presentation's plan, a change to a slate): what it
 * cost comes back (nothing-made.mjs). → the words that say so, or ''
 */
export async function giveBackRequest(action) {
  if (!meterOn() || !action?.finished || !action.hold || typeof meter.giveBack !== 'function') return ''
  const paid = PAID.has(action.route) && action.refs?.length > 0
  action.gone = true
  await meter.giveBack({ opening: action }).catch(error => console.error('AI meter could not give a request back', error.message)) // eslint-disable-line no-console
  return paid && !action.refs.length ? notCharged({ route: action.route }) : ''
}

// What the page asked for and may stop (unlessLeft), and its first look whether it was: right as its request is done, before the charge.
const asks = new AsyncLocalStorage()
async function answeredUnlessLeft(action, fn) {
  const ask = asks.getStore()
  try {
    const answer = await fn(action)
    if (await ask?.left()) markNothingMade()
    return answer
  } catch (error) {
    // (the agent's own words in an error are an answer too: showsAnswer)
    if (ask && answers.has(error) && await ask.left()) throw ask.stopped()
    throw error
  }
}
/**
 * fn answers what somebody asked for and may stop meanwhile. left() → whether they did, looked at as the agent is done: then it ends as a
 * request that made nothing (markNothingMade), what was made goes (dropped(answer)), and the answer is stopped(), an error: what is not
 * counted is never sent. Once an answer was sent it counts, whatever is pressed then.
 */
export async function unlessLeft({ left, dropped = null, stopped }, fn) {
  if (!meterOn()) {
    // (nothing is counted here, and what was stopped is not shown all the same)
    const gone = () => left().catch(() => false)
    if (await gone()) throw stopped()
    const answer = await fn()
    if (!await gone()) return answer
    await dropped?.(answer)
    throw stopped()
  }
  let is = null, over = false, given = false
  const later = []
  // (nobody can tell: it goes on as ever)
  const look = async () => { is = is || await left().catch((error) => { console.error('AI meter could not see whether an ask was stopped', error.message); return false }); return is } // eslint-disable-line no-console
  // (stopped, and its page no longer waited for: what is still under way for it is never counted.) What it began and what goes on after it (a design being made) is no longer this ask: a Stop under its name changes nothing there.
  const ask = { stopped, left: async () => wasStopped() || (!over && look()), later: (one) => { if (!over) later.push(one); return !over || !given } }
  return shownOrFree(() => asks.run(ask, async () => {
    // (stopped while it waited its turn: the agent isn't asked at all)
    if (await look()) throw stopped()
    is = null
    try {
      const answer = await fn()
      over = true
      if (is === null) await look()
      // (heard after it was charged and before it is sent: nobody is shown it, so what it cost comes back, as shownOrFree does)
      is = is || wasStopped()
      given = !is
      if (given) return answer
      await dropped?.(answer)
      throw stopped()
    } finally {
      over = true
      if (given) for (const one of later) await one().catch((error) => console.error('What an answer leaves for the next one could not be kept', error.message)) // eslint-disable-line no-console
    }
  }))
}
/**
 * What is kept of an answer for whoever asks the same again (a drawn picture, by its words) is kept once the ask it was made in is answered:
 * of one that was stopped or failed, which costs nothing, nothing is, or it would be had for nothing by asking again. → whether it waits for that; false: no ask is open, do it now.
 */
export const onceGiven = (keep) => asks.getStore()?.later(keep) ?? false

// The person's requests that ended well inside a method whose answer is still to be shown (shownOrFree).
const ended = new AsyncLocalStorage()
/**
 * fn answers with something to be shown. When it throws after all (the slate changed in the very moment after the charge), they were shown
 * nothing: what its requests cost comes back, and the error says so.
 */
export async function shownOrFree(fn) {
  if (!meterOn() || ended.getStore()) return fn()
  const requests = []
  try { return await ended.run(requests, fn) } catch (error) {
    let free = ''
    for (const request of requests) {
      if (!request.finished) request.closing?.then(() => giveBackRequest(request))
      else free = await giveBackRequest(request) || free // eslint-disable-line no-await-in-loop
    }
    saidIn(error, free, true)
    throw error
  }
}

/**
 * runAIAction for searches that only serve something else (the pictures of a presentation), which may come to nothing afterwards: fn is
 * given what giveBackSearches takes. Inside a request that still runs they are charged by that one, among all else it does, so what each
 * of them cost is written down here: charged on that request (`entries`), or as a use of its own (`uses`: chargeMade).
 */
export async function runSearches(opts, fn) {
  const around = currentAIAction()
  // id: what is saved with one of them carries it (paidBy); makes: their charges are open until delivered(group)
  const group = { id: randomUUID(), action: null, joined: false, uses: [], entries: [], opened: [], makes: opts.makes ?? null, running: 0, back: false }
  return runAIAction(opts, (action) => {
    group.action = action
    group.joined = Boolean(action) && action === around
    return groups.run(group, () => fn(group))
  })
}
const groups = new AsyncLocalStorage()
// (a picture that is generated meanwhile is a request of its own, with its own bill)
const groupOf = (action) => { const group = groups.getStore(); return group?.joined && group.action === action ? group : null }

/** What runSearches gave its fn comes back: nobody got anything of those searches. One whose late work still runs is given back once that has ended. → whether nothing of it is charged now */
export async function giveBackSearches(group) {
  if (!meterOn() || !group?.action) return true
  group.gone = true
  if (group.joined) {
    group.back = true
    return giveBackJoined(group)
  }
  const { action } = group
  const all = async () => {
    const uses = [action, ...(action.fixedUses ?? [])]
    for (const use of uses) await giveBackRequest(use) // eslint-disable-line no-await-in-loop
    return !uses.some((use) => PAID.has(use.route) && use.refs?.length)
  }
  if (action.finished) return all()
  action.closing?.then(all)
  return false
}
// Only the searches: all else the request around them did stays as it is.
async function giveBackJoined({ action, uses, entries, running }) {
  for (const use of uses) await giveBackRequest(use) // eslint-disable-line no-await-in-loop
  const taken = entries.splice(0)
  // (the request may be charging them at this very moment: settle looks at this)
  for (const entry of taken) entry.back = true
  const mine = new Set(taken.map(({ ref }) => ref))
  let stuck = false
  if (PAID.has(action.route) && !action.bill && mine.size) {
    // not charged yet (allOrNothing): it never is, and is Slatebox's own cost
    const waiting = action.waiting?.filter(({ ref }) => mine.has(ref)) ?? []
    if (waiting.length) {
      action.waiting = action.waiting.filter(({ ref }) => !mine.has(ref))
      await meter.takeLoss?.(action, waiting.reduce((sum, entry) => sum + costOf(entry), 0))?.catch?.((error) => console.error('[meter] a loss could not be counted', error.message))
      for (const entry of waiting) await meter.record(action, { ...entry, absorbed: true }).catch((error) => console.error('AI meter could not record a call', error.message)) // eslint-disable-line no-await-in-loop
    }
    // charged as they came: taken off the request's own list first, so nothing gives them back twice
    const refs = action.refs?.filter(({ ref }) => mine.has(ref)) ?? []
    if (refs.length) {
      action.refs = action.refs.filter(({ ref }) => !mine.has(ref))
      await meter.giveBack?.({ action: { ...action, refs, finished: false } }).catch((error) => console.error('AI meter could not give a search back', error.message))
      stuck = refs.length > 0 // (nothing-made.mjs takes out of the list what is back)
    }
  }
  return !running && !stuck && !uses.some((use) => PAID.has(use.route) && use.refs?.length)
}

// A drawing on a new slate that came to nothing (known only after its method has answered: keepActionOpen) ends as a
// failed request does, and everything it cost the person comes back, the call that opened it included (nothing-made.mjs).
async function close(action, ok) {
  await meter.finish(action, { ok: ok && action.emptyDrawing !== true })
  if (action.emptyDrawing) { await meter.giveBack?.({ action, opening: action.opening ?? null }); return }
  // (a drawing of which nothing was seen to be saved stays open: whether it is there is looked up, open-charges.mjs)
  if (!action.untilShown || !(action.makes ? action.saved : ok)) return
  await delivered(action)
  if (action.opening) await delivered(action.opening)
}

// The first call of a drawing (openai.welcome: which kind of slate) has a name of its own, which its answer gives to the page and the
// page's next call, the drawing, carries. So the two share one fate, whatever the person draws after: a drawing that comes to nothing
// gives back its own opening, and no other drawing keeps or returns it. It is remembered here until its drawing begins; its charge
// stays open until something of that drawing is saved, on any server (paidStamp, open-charges.mjs).
const OPENING_MS = 15 * 60_000
const openings = new Map()
// who: { userId, shareId }. → its name, for the page
export function rememberOpening({ userId, shareId }) {
  const action = currentAIAction()
  if (!meterOn() || !action) return null
  const now = Date.now()
  for (const [id, one] of openings) if (one.until < now || openings.size > 5000) openings.delete(id)
  openings.set(action.actionId, { action, userId, shareId, until: now + OPENING_MS })
  return action.actionId
}
// The opening of that name. No name (a page from before it): all this person's on that slate.
function takeOpenings({ userId, shareId, id = null }) {
  const mine = [...openings].filter(([name, one]) => (!id || name === id) && one.userId === userId && one.shareId === shareId)
  for (const [name] of mine) openings.delete(name)
  return mine.filter(([, one]) => one.until >= Date.now()).map(([, one]) => one.action)
}

// The running request is the drawing that the opening named id led to. One that names none can't be told from any other, so what
// this person was charged for an opening on that slate goes back, however the drawing ends.
export async function takeUpOpening({ userId, shareId, id = null }) {
  const action = currentAIAction()
  if (!meterOn() || !action) return
  if (!id) { await giveBackOpening({ userId, shareId }); return }
  action.openedBy = id
  const [opening] = takeOpenings({ userId, shareId, id })
  if (opening && opening !== action) action.opening = opening
}

// The running request drew nothing on a new slate.
export function markEmptyDrawing() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished) return
  action.emptyDrawing = true
  if (action.hold?.agent) action.hold.nothingMade = true
}

/**
 * The running request drew nothing, and the person is being told: what it cost them comes back now, not when it ends, so that
 * the words are true. → those words, or '' (where nobody is charged)
 */
export async function drewNothing() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished) return ''
  markEmptyDrawing()
  if (PAID.has(action.route)) {
    await meter.giveBack?.({ action, opening: action.opening ?? null })
    return action.refs?.length ? '' : notCharged({ route: action.route })
  }
  return action.hold?.agent && action.hold.counted && !action.hold.ownServed ? notCharged({ route: action.route }) : ''
}

// The running drawing's first answer was no drawing. → whether Slatebox may ask once more by itself, the first try paid by it
// (nothing-made.mjs): not past today's limits, and nobody pays twice without having pressed something.
export async function mayTryAgain() {
  const action = currentAIAction()
  if (!meterOn()) return true
  if (!action || action.finished || await absorbedCapReached()) return false
  // (nor past what this request may spend: the second try would be sent and stopped)
  if (action.route !== 'byok' && action.spentMicros >= action.ceilingMicros) return false
  return (await meter.giveBackTry?.(action)) === true
}

// The drawing was refused before it started (the meter): the call that opened it made nothing either.
export async function giveBackOpening({ userId, shareId, id = null }) {
  if (!meterOn()) return
  for (const opening of takeOpenings({ userId, shareId, id })) await meter.giveBack?.({ opening }) // eslint-disable-line no-await-in-loop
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
// failing are still bounded by the day's spend cap. On every other route a request that is whole or nothing (allOrNothing)
// ends as one that failed does. asks: its answer asks the person for what only they know, in their own language: nothing failed, so
// no sentence about the bill is put behind it.
export function markNothingMade({ asks = false } = {}) {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished) return false
  if (action.whole) action.nothing = true
  if (asks) action.asks = true
  if (!action.hold?.agent) return false
  action.nothing = true
  action.hold.nothingMade = true
  return true
}

/**
 * Sets more aside for a request that keeps every call inside its hold, before it stops for want of money: what is really
 * left, under every cap (meter-core.mjs raise). → { micros } added, and with none, short: why ('left', 'busy', 'crowded', 'run')
 */
export async function raiseAction(action, { wantMicros, leastMicros }) {
  if (!meterOn() || !action || typeof meter.raise !== 'function') return { micros: 0, short: 'left' }
  return meter.raise(action, { wantMicros, leastMicros })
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
  action.sent = true
  if (entry.refused === true) action.bill?.wordsRefused()
  // (billed false: it answered that it did nothing, so nobody pays for it)
  const priced = entry.billed === false ? { ...entry, costMicros: 0 } : entry.usage ? { ...entry } : { ...entry, costMicros: action.perCallMicros || action.estimateMicros || 5000 }
  // it was over with nothing to show (settleCharges(false)) while this call was still on its way: our own cost as well
  if (action.unpaid) priced.absorbed = true
  // begun once more, for nothing they did (secondTry): Slatebox's own cost, at the end or now
  if (action.again && action.route !== 'byok' && !action.hold?.agent && priced.absorbed !== true) { if (action.waiting) priced.again = true; else priced.absorbed = true }
  // nothing to show for it yet (holdCharges): what it cost waits, and still counts toward the request's ceiling
  if (action.waiting && priced.absorbed !== true) {
    action.waiting.push(priced)
    apart.getStore()?.push(priced)
    action.spentMicros = (action.spentMicros || 0) + costOf(priced)
    return action.spentMicros >= action.ceilingMicros ? { stop: true, abortMessage: stopWords(action) } : { stop: false }
  }
  const { costMicros = 0, absorbed = false } = await meter.record(action, priced)
  if (absorbed) return { stop: false }
  action.spentMicros = (action.spentMicros || 0) + costMicros
  // A request that fits every call to its hold decides before the next one, and may set more aside for it (raiseAction).
  if (action.fitsHold && !action.hold?.freed) return { stop: false }
  // An own key has no ceiling: the person pays their provider.
  if (action.route !== 'byok' && action.spentMicros >= action.ceilingMicros) {
    return { stop: true, abortMessage: stopWords(action) }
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
export const stoppedAtCeiling = (response) => Boolean(response?.abort && [CEILING_MESSAGE, AGENT_SHARE_MESSAGE, LENT_MESSAGE, LENT_AWAY_MESSAGE].includes(response.abortMessage))

/**
 * The running request's calls are not charged yet: it has nothing to show the person. settleCharges(true), when the first
 * whole thing is shown, charges them all and every later one as it comes; settleCharges(false), at the end of one that
 * never had anything, records them, and any still on its way, as Slatebox's own cost ('absorbed', as a failed attempt is),
 * so the person pays nothing (failed: it could not be made, through no doing of theirs: meter-core.mjs designFailed). It ends the request's holding for good: never call it where something may still be shown.
 * A server that stops before either charges nobody. Never on an own key: the provider has charged its owner already.
 * → whether they are held.
 */
export function holdCharges() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || action.route === 'byok') return false
  action.waiting ??= []
  return true
}
const apart = new AsyncLocalStorage()
/**
 * What one part of a request costs, for a part that may be missing from what the request makes (a picture nobody could draw). run(fn): its
 * calls, kept apart. ours(yes): whether Slatebox pays for them, as long as the request's charges still wait (holdCharges).
 */
export function costApart() {
  const entries = []
  return { run: (fn) => apart.run(entries, fn), ours: (yes) => { for (const entry of entries) entry.again = yes } }
}
export async function settleCharges(made, { failed = false } = {}) {
  const action = currentAIAction(), held = Boolean(action?.waiting)
  await settle(action, made, { sure: true })
  if (held && !made && failed) await meter.designFailed?.(action)
}

/** What a call costs, in micro-dollars. */
export const costOf = (entry) => entry.costMicros ?? aiCostMicros({ model: entry.model, usage: entry.usage, connection: entry.connection ?? null, provider: entry.provider ?? null }).costMicros
// sure: what they were for is there already, so none of them is noted as open
async function settle(action, made, { sure = false } = {}) {
  const waiting = action?.waiting
  if (!waiting) return
  action.waiting = null
  if (!made) action.unpaid = true
  if (!made && action.hold?.agent) action.hold.nothingMade = true
  for (const entry of waiting) {
    try {
      const theirs = made && !entry.again
      await meter.record(action, theirs ? { ...entry, ...(sure && { sure }) } : { ...entry, absorbed: true })
      // a search that was given back (giveBackSearches) while these were being written goes back now
      const refs = theirs && entry.back === true ? action.refs?.filter(({ ref }) => ref === entry.ref) ?? [] : []
      if (refs.length) {
        action.refs = action.refs.filter(({ ref }) => ref !== entry.ref)
        await meter.giveBack?.({ action: { ...action, refs, finished: false } })
      }
    } catch (error) {
      console.error('AI meter could not record a call', error.message) // eslint-disable-line no-console
    }
  }
}

/**
 * The running request begins its thing once more, because what it had was not good enough to show: what it takes from here is
 * Slatebox's own cost, also when the person gets their thing. So it asks first, as a drawing on a new slate does (mayTryAgain): not past the
 * person's second tries of the day nor everybody's ceiling, and what it takes counts on the person's day. (On the free agent allowance a
 * request is one use, however often it tries, and on an own key it goes on as any repair does.)
 * → whether it may: with false what there is stands, and nothing more is asked for
 */
export async function secondTry() {
  const action = currentAIAction()
  if (!meterOn() || !action || action.again) return true
  if (action.finished) return false
  if (action.route !== 'byok') {
    if ((action.spentMicros || 0) >= action.ceilingMicros || await absorbedCapReached()) return false
    if (PAID.has(action.route)) {
      const costMicros = action.spentMicros || 0
      if (await Promise.resolve(meter.takeTry?.(action, costMicros)).catch(() => false) !== true) return false
      action.tried = costMicros
    }
  }
  action.again = true
  return true
}

/**
 * A drawing the person pays for only when all of it is there: fn's calls are charged once it is known (holdCharges). An answer that
 * is `short`, or an error that says it was `unusable`, costs them nothing, and a free request comes back.
 * → fn's result, with { free: true } where it was short and would have cost them something
 * Only inside a whole request (runAIAction allOrNothing), which charges for no failure: outside one, an error not marked so is charged.
 */
export async function paidWhenWhole(fn) {
  const action = currentAIAction()
  if (!meterOn() || !action || action.finished || action.route === 'byok') return fn()
  // (what the agent allowance spent stays on the person's day, which bounds asks that keep failing)
  const held = !action.hold?.agent && !action.waiting && holdCharges()
  let free = false
  try {
    const result = await fn()
    free = result?.short === true
    return free ? { ...result, free } : result
  } catch (error) {
    free = error?.unusable === true
    throw error
  } finally {
    // (whoever pays: one of the day's requests comes back too)
    if (free) { action.nothing = true; markNothingMade() }
    if (held) await settleCharges(!free)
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
  const group = groupOf(action)
  const searches = groups.getStore()
  // (inside a request whose charges wait they are that one's)
  const open = searches?.makes && searches.action === action && !(group && action.waiting) ? { open: { by: searches.id, what: searches.makes, list: searches.opened } } : {}
  // (at work from here on, not only once its money is set aside: giveBackSearches may ask meanwhile)
  if (group) group.running += 1
  let use = action
  if (own) {
    try { use = await meter.begin(fixedUse(action, entry)) } catch (error) { if (group) group.running -= 1; throw error }
    (action.fixedUses ??= []).push(use)
    group?.uses.push(use)
  }
  use.sent = true
  let ok = false
  try {
    let made, failed = null
    try { made = await make(use) } catch (error) { failed = error }
    if (!failed && usable(made) && use.waiting) {
      // (its request has nothing to show yet: this waits with the rest of it)
      use.waiting.push(own || group ? entry : { ...entry, ...open })
      use.spentMicros = (use.spentMicros || 0) + costOf(entry)
      ok = true
      if (!own) group?.entries.push(entry)
    } else if (!failed && usable(made)) {
      const { costMicros = 0 } = await meter.record(use, use.unpaid ? { ...entry, absorbed: true } : { ...entry, ...open })
      use.spentMicros = (use.spentMicros || 0) + costMicros
      ok = true
      if (!own) group?.entries.push(entry)
    } else {
      action.freeRoute = use.route
      if (failed?.refused === true) use.bill?.wordsRefused()
      // (one that was made and is no use, `made`, goes on the bill of a request that has one, whenMade: settled as nothing made it is
      // ours, and counts toward the day's ceilings for that. One that was not made counts apart: no retry of anybody's waits for it)
      const billed = (failed ?? made)?.billed !== false
      if (billed || (failed && use.bill)) await meter.record(use, use.bill && failed?.made === true ? entry : { ...entry, ...(!billed && { costMicros: 0 }), absorbed: true, ...(use.bill && { unmade: true }) })
    }
    if (failed) throw failed
    return made
  } finally {
    if (own) await meter.finish(use, { ok })
    if (group) {
      group.running -= 1
      // (it came after the others had gone back)
      if (group.back) await giveBackJoined(group)
    }
  }
}

/** The running request's last use with a fixed price gave nothing: that it cost the person nothing, in words, or ''. */
export const freeWords = () => (meterOn() ? notCharged({ route: currentAIAction()?.freeRoute }) : '')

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
