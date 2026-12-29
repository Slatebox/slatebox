// Opening a slate waits for one answer after another (a saved login, a new guest, its login, the slate's address, the
// canvas's code, the slate). Each comes back in well under a second, but an answer can also never come and no error
// with it, and the page then showed its loader forever (a guest on /new?empty=1, TEST 2026-12-18: the account and its
// token were made, and nothing followed; why is not known). So each of these waits has a limit here:
//
//   1. at the limit, recover once: the connection is made afresh and Meteor asks again, under the same names, for
//      everything still unanswered (startWait.js), unless something else the page asked for is not safe to ask twice
//      (mayAskAgain). The server answers the same guest again (guest-start.mjs);
//   2. at the limit again, say so, with Try again.
//
// The first wait is never given up: its answer, however late, opens the slate, also while Try again shows. Nothing is
// added to a start that works: its answer is passed on as it comes.
// Plain JavaScript, no Meteor: the clock and the timers are passed in by the tests.

// How long one step may take before the page tries again. Measured on TEST, a whole start (four of these steps) takes
// 0.7 to 0.8 s (median; 1.4 s at most in 160). A step is one small question and answer, so 15 s is more than ten times
// the slowest whole start: room for a phone on a 2G connection (round trips of 1 to 3 s) that is also making its first
// connection. Meteor itself needs about 32 s to notice a connection that died without saying so.
export const STEP_MS = 15000
// What carries a lot of data: a slate that may be large, and a page's code. At 400 kbit/s, 45 s is 2 MB. These are
// never asked again while they may be on their way (a slow download that works would start over): Try again is offered.
// A slate is asked for once more only when the connection answers a ping meanwhile (client/largeSlate.js).
export const DATA_MS = 45000
// The canvas's code took 30 to 39 s at 400 kbit/s (2026-12-18), and Try again would fetch all of it from the start: room
// for half that speed. (A request for it that is never answered is asked again after 20 s: packages/dynamic-import.)
export const CODE_MS = 90000
// A timer this late ran on a page that was asleep or frozen (a closed laptop, a tab in the background), where nothing
// could have arrived: the limit starts again.
export const ASLEEP_MS = 2000

export const STEPS = Object.freeze(['resume', 'create', 'login', 'share', 'keep', 'first', 'talk', 'account', 'open', 'draw', 'code'])
export const SLOW_LINE = 'Slatebox is taking too long to answer. Check your connection and try again.'

/**
 * Wait for `run()` with a limit. Answers what it answers, or throws what it throws.
 * - recover(run): called once, at the first limit; may answer a promise of { done: true, value }, which then counts as the
 *   answer too. Without it the first limit is the last.
 * - stallMs: how long after recover() the last limit is (limitMs, unless said).
 * - onStalled(): called at the last limit, and the wait goes on. Without it the wait ends there with stalledError().
 * - onEnd(how, waitedMs): 'stalled' at the last limit, 'recovered' when the answer came after recover() and before it.
 *   Never called for a start that kept within its limit.
 * - gone(): the page has moved on; nothing more is done or told.
 */
export function boundedWait(run, {
  limitMs = STEP_MS, stallMs = limitMs, recover = null, onStalled = null, onEnd = () => {}, gone = () => false,
  stalledError = () => new Error(SLOW_LINE),
  now = () => Date.now(), setTimer = setTimeout, clearTimer = clearTimeout,
} = {}) {
  return new Promise((resolve, reject) => {
    const began = now()
    let timer = null
    let settled = false
    let recovered = false
    let stalled = false
    const settle = (pass) => (value) => {
      if (settled) return
      settled = true
      clearTimer(timer)
      if (recovered && !stalled && !gone()) onEnd('recovered', now() - began)
      pass(value)
    }
    const arm = () => {
      const ms = recovered ? stallMs : limitMs
      const due = now() + ms
      timer = setTimer(() => {
        if (settled || gone()) return
        if (now() - due > ASLEEP_MS) { arm(); return }
        if (recover && !recovered) {
          recovered = true
          arm()
          // (a recovery that fails is no answer: the wait goes on to its last limit)
          Promise.resolve().then(() => recover(run)).then((answer) => { if (answer?.done) settle(resolve)(answer.value) }, () => {})
          return
        }
        stalled = true
        onEnd('stalled', now() - began)
        if (onStalled) onStalled()
        else settle(reject)(stalledError())
      }, ms)
    }
    arm()
    // (at once, so nothing is asked later than it would have been)
    let asked
    try { asked = Promise.resolve(run()) } catch (error) { asked = Promise.reject(error) }
    asked.then(settle(resolve), settle(reject))
  })
}

/**
 * Where Meteor's queue of unanswered methods holds `method`: 'queued' (not sent: an earlier one holds it back), 'sent'
 * (no answer yet), 'answered' (its answer came, its data did not) or 'none' (nothing waits), and the names of the
 * methods ahead of it, which is what holds a queued one back. Names only, never what was sent.
 */
export function methodWait(blocks, method) {
  const behind = []
  for (const block of Array.isArray(blocks) ? blocks : []) {
    for (const invoker of block?.methods ?? []) {
      /* eslint-disable no-underscore-dangle */
      const name = invoker?._message?.method
      if (name === method) return { state: invoker._methodResult ? 'answered' : invoker.sentMessage ? 'sent' : 'queued', behind: behind.slice(0, 5) }
      /* eslint-enable no-underscore-dangle */
      if (typeof name === 'string') behind.push(name)
    }
  }
  return { state: 'none', behind: behind.slice(0, 5) }
}

// A fresh connection makes Meteor ask every unanswered method again, the page's other ones too. These may be: they only
// read, or the server does them once however often they are asked (a guest by its start key, a first slate by its
// requestId, a diagram from a link by what it draws, a save by the slate's id and revision). Only growth.visit and
// growth.drawLink may count one visit, or one press, twice.
const REPEATABLE = Object.freeze([
  'login', 'users.createAnonymous', 'users.createGuestFromLink', 'slates.generateShareId', 'slates.open', 'slates.update', 'firstSlate.create', 'firstSlate.open',
  'drawLink.keep', 'collaborators.init', 'connection.report', 'growth.visit', 'growth.drawLink',
  'architecturePublic.view', 'courses.catalog', 'google.status', 'invites.pendingEmail', 'live.zoom.importReady', 'madeWith.status',
  'organizationSettings.getByQuery', 'places.pending', 'places.suggested', 'recipes.notesOn', 'recipes.syncedOn',
  'start.tiles.list', 'teams.pageShows', 'trail.get', 'walkthroughs.list', 'workshops.account',
])

/**
 * Whether the page may connect afresh by itself: nothing the server may already be doing would be done twice by it (an
 * agent's answer, a payment, a copy: whatever REPEATABLE does not name). What was never sent, or is answered, is no risk.
 */
export function mayAskAgain(blocks) {
  /* eslint-disable no-underscore-dangle */
  return (Array.isArray(blocks) ? blocks : []).every((block) => (block?.methods ?? []).every((invoker) => (
    !invoker?.sentMessage || Boolean(invoker._methodResult) || (!invoker.noRetry && REPEATABLE.includes(invoker._message?.method)))))
  /* eslint-enable no-underscore-dangle */
}
