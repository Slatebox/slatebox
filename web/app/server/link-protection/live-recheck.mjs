// Access that ends while something is open: a subscription to one slate's comments, chat, agent runs or transcripts, or to a
// project's recipes, asks its rule again whenever something the answer rests on changes, and when its link's end date
// comes, and stops when the answer is no longer the one it was opened with. The collaboration relay's room token ends at
// the link's end date too (common/slate-open-role.mjs guardEnd, collaborator-details.mjs).
// Meteor-free: the wiring is live-recheck-meteor.js.
import { isGuarded } from './guard.mjs'

// setTimeout holds at most about 24.8 days; a later end date is waited for a day at a time.
export const RECHECK_MAX_DELAY_MS = 24 * 3600000

// A question that cannot be read, or that never comes back, is not a no. What was open stays, is asked again this soon, and
// ends when no whole answer has come in UNANSWERED_MS. Nothing is opened on it.
export const ASK_AGAIN_MS = 2000
export const UNANSWERED_MS = 30000
// one read is waited for this long, then it counts as unanswered
export const ANSWER_MS = 10000
// and after this long the others who wait to be asked no longer wait for it
export const HOLD_MS = 1000

const endOf = (guard) => {
  const at = guard?.expiresAt instanceof Date ? guard.expiresAt.getTime() : guard?.expiresAt ? new Date(guard.expiresAt).getTime() : NaN
  return Number.isFinite(at) ? at : null
}

/**
 * Whether this feed's person may still read the slate, decided at every question (Meteor-free; the wiring is
 * live-recheck-meteor.js). fresh: the slate as the slates collection holds it now, or null when it is not there (in the
 * trash, or deleted for good). read(slate, options?): canReadSlate for this person. may(userId, slate): a stronger right the
 * publication asked for. ownerWhileTrashed(): who owns the slate now while it waits in the trash, or null. recipe(onlyByLink):
 * records whether the Living architecture link is the only thing admitting them, so the regular pass asks every time it is.
 *  - The owner reads their own slate, against who owns it NOW, and keeps their own open page through the trash so delete +
 *    restore needs no reload; a former owner (ownership moved) ends within one pass, and a slate deleted for good ends.
 *  - The link may be the only thing letting them in now or since they opened: ask without it first, and only with it if that
 *    is no, so someone taken off the project while the link is open is caught when the link later closes.
 */
export async function slateStillReadable({ sub, fresh, may, architectureLink, read, ownerWhileTrashed, recipe }) {
  if (!fresh) return Boolean(sub.userId) && (await ownerWhileTrashed()) === sub.userId
  if (may) return may(sub.userId, fresh)
  if (!architectureLink) return read(fresh)
  const without = await read(fresh)
  if (without) { recipe(false); return true }
  const withLink = await read(fresh, { architectureLink: true })
  recipe(withLink)
  return withLink
}

/** The first end date still to come among a slate's protected link rows, as ms, or null. */
export function nextLinkEnd(rows, now = Date.now()) {
  let next = null
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!isGuarded(row)) continue
    const end = endOf(row.guard)
    if (end !== null && end > now && (next === null || end < next)) next = end
  }
  return next
}

// How soon a change is asked about, and before which others when many wait:
//   now    it names this person, or is their own account's: at once, before everyone else's
//   join   a subscription that has just opened, unless its question is answered already
//   soon   it may concern anyone there (a team's grant, a link, the owner): together with what comes just after it
//   mark   the slate's sharing was marked (sharingRevision) and nothing else about it changed, which does not say for whom:
//          the first at once, then no more than once a second for each person (what a removal, a link or a slate made
//          private changes is heard by itself beside it)
//   retry  the last question went unanswered
//   later  the project was marked, which it is for everyone let in too: what a removal changes is heard by itself, so this
//          is only the net under it
export const SOON_MS = 25
export const MARK_REST_MS = 1000
export const LATER_MS = 3000
const LINE = { now: 0, join: 1, soon: 1, mark: 1, retry: 1, later: 2 }
const WAIT = { now: 0, join: 0, soon: SOON_MS, retry: ASK_AGAIN_MS, later: LATER_MS }

/** Watches shared by everyone who needs them: one of a kind and id, open while anyone listens. */
function createShared(open, inTime) {
  const held = new Map()
  return {
    size: () => held.size,
    /** hear(said) at each change from now on. → { ready, stop } */
    listen(key, hear) {
      let one = held.get(key)
      if (!one) {
        one = { hear: new Set(), handle: null, failed: false }
        const opening = Promise.resolve().then(() => open(key, (said) => { for (const fn of [...one.hear]) fn(said) }))
          .then((handle) => { if (one.hear.size && !one.failed) one.handle = handle; else handle.stop() })
        one.ready = inTime(() => opening)
        // one that comes after all is let go, and whoever needs it next opens another
        one.ready.catch(() => { one.failed = true; if (held.get(key) === one) held.delete(key) })
        held.set(key, one)
      }
      const fn = (said) => hear(said)
      one.hear.add(fn)
      return {
        ready: one.ready,
        stop() {
          if (!one.hear.delete(fn) || one.hear.size) return
          if (held.get(key) === one) held.delete(key)
          one.handle?.stop()
        },
      }
    },
  }
}

/**
 * One watch for each person and slate (or project), shared by all their open subscriptions: a change is asked about once,
 * whatever is open, and changes close together are asked about together.
 *
 * open(key, tell) → a handle with stop(), or a promise of one: key is "<kind>:<id>" of
 *   slate     where the slate is, whose it is, its sharing's mark, and its end (slate-marks.mjs)
 *   named     the slate's own sharing rows
 *   person    the person's teams and claims
 *   project   one project or folder: its owner, team, place and mark
 *   grants    a project's grants
 *   given     the grants and projects a person has by name
 *   team      a team's grants and projects
 *   and calls tell({ when: 'now'|'soon'|'mark'|'later', who? }); who: the one person it concerns.
 * readSlate(slateId), driveIdOf(projectId), teamOf(userId): read now. nextEnd(slateId) → the next link end date (ms) or null.
 * regular: regular-pass.mjs. atOnce: how many are asked at the same time.
 * Every one of these may fail or never come back: ANSWER_MS is the limit of each, on its own.
 */
export function createLiveRecheck({ open, readSlate, driveIdOf = async () => null, teamOf = async () => null, nextEnd = async () => null, regular = null, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, atOnce = 8 }) {
  // what a read answers, or a failure once it has not in ANSWER_MS
  const inTime = (fn) => new Promise((resolve, reject) => {
    const timer = setTimer(() => reject(new Error('no answer in time')), ANSWER_MS)
    Promise.resolve().then(fn).finally(() => clearTimer(timer)).then(resolve, reject)
  })
  const slateOf = (slateId) => inTime(() => readSlate(slateId))
  const seats = new Map()
  const watches = createShared(open, inTime)
  const lines = [new Set(), new Set(), new Set()]
  let working = 0

  // What a seat's questions were answered stands for whoever opens one more thing there, as it does for those already
  // open, until something is heard: everything it rests on is watched. (A canvas opens five parts, one after another.)
  function doubt(seat) {
    seat.heard += 1
    seat.settled = false
    seat.known.clear()
  }

  // The next recheck of a seat, started at or after this call. → a promise that is over when it is
  function again(seat, when) {
    if (seat.over) return Promise.resolve()
    if (when !== 'join') doubt(seat)
    const line = LINE[when]
    const at = when === 'mark' ? Math.max(now() + SOON_MS, seat.marked + MARK_REST_MS) : now() + WAIT[when]
    let turn = seat.turn
    if (!turn) {
      turn = { line, at, timer: null, due: false, marked: when === 'mark' }
      turn.over = new Promise((resolve) => { turn.done = resolve })
      seat.turn = turn
    } else {
      const sooner = line < turn.line
      if (sooner) {
        if (lines[turn.line].delete(seat)) lines[line].add(seat)
        turn.line = line
      }
      turn.marked ||= when === 'mark'
      if (turn.due || at >= turn.at) return turn.over
      turn.at = at
    }
    clearTimer(turn.timer)
    const wait = turn.at - now()
    if (wait <= 0) due(seat)
    else turn.timer = setTimer(() => { if (seat.turn === turn) due(seat) }, wait)
    return turn.over
  }

  function due(seat) {
    seat.turn.due = true
    if (!seat.busy) lines[seat.turn.line].add(seat)
    work()
  }

  function work() {
    while (working < atOnce) {
      const line = lines.find((one) => one.size)
      if (!line) return
      const [seat] = line
      line.delete(seat)
      const { turn } = seat
      seat.turn = null
      seat.busy = true
      if (turn.marked) seat.marked = now()
      working += 1
      let hold = null
      const free = () => { if (hold === null) return; clearTimer(hold); hold = null; working -= 1 }
      hold = setTimer(() => { free(); work() }, HOLD_MS)
      recheck(seat).catch(() => { for (const one of [...seat.members]) finish(one) }).then(() => {
        seat.busy = false
        free()
        turn.done()
        if (seat.turn?.due) lines[seat.turn.line].add(seat)
        work()
      })
    }
  }

  function finish(one) {
    if (one.leave()) one.end()
  }

  // Ends what has had no whole answer since it was asked, UNANSWERED_MS ago or more, whatever is still being waited for.
  function overdue(seat) {
    seat.limit = null
    for (const one of [...seat.members]) if (one.since !== null && now() - one.since >= UNANSWERED_MS) finish(one)
    limit(seat)
  }

  function limit(seat) {
    clearTimer(seat.limit)
    seat.limit = null
    const since = Math.min(...[...seat.members].map((one) => one.since ?? Infinity))
    if (!seat.over && since < Infinity) seat.limit = setTimer(() => overdue(seat), Math.max(since + UNANSWERED_MS - now(), 0))
  }

  async function recheck(seat) {
    // what is asked for each is read after it came, and after everything its answer rests on is watched
    const { settled: quiet, heard } = seat
    const present = [...seat.members].filter((one) => !quiet || seat.known.get(one.name) !== one.want)
    if (!present.length) return
    for (const one of present) one.since ??= now()
    if (!seat.limit) limit(seat)
    const answers = new Map()
    let whole = true
    try {
      const subject = quiet ? await (seat.slateId && slateOf(seat.slateId)) : await seat.place(seat)
      await Promise.all([...new Map(present.map((one) => [one.name, one.ask]))].map(async ([name, ask]) => {
        let late = false // what an answer says after its time counts for nothing: another was asked for since
        const unmarked = (yes) => { if (late) return; if (yes) seat.unmarked.add(name); else seat.unmarked.delete(name) }
        try { answers.set(name, await inTime(() => ask(subject, unmarked))) } catch { return } finally { late = true } // not known: asked again
        // a no ends what it is about at once, whatever else is still being answered
        for (const one of present) if (one.name === name && one.want !== answers.get(name)) finish(one)
      }))
      if (seat.heard === heard) {
        seat.settled = true
        for (const [name, answer] of answers) seat.known.set(name, answer)
      }
    } catch { whole = false }
    if (whole && !quiet && !seat.over && seat.slateId) {
      try {
        const end = await inTime(() => nextEnd(seat.slateId))
        if (seat.over) return
        clearTimer(seat.timer)
        // a moment after the end, so the rule sees it as ended
        seat.timer = end === null ? null : setTimer(() => { again(seat, 'now') }, Math.min(Math.max(end - now() + 50, 50), RECHECK_MAX_DELAY_MS))
      } catch { whole = false }
    }
    let retry = false
    for (const one of present) {
      if (whole && answers.has(one.name)) { one.since = null; one.open = true }
      else if (!one.open) finish(one)
      else retry = true
    }
    if (seat.over) return
    limit(seat)
    if (retry) again(seat, 'retry')
  }

  /** Listens to these, and no longer to what is not among them. → whether any of them is new */
  async function listenTo(seat, keys) {
    if (seat.over) return false
    const wanted = new Set(keys)
    const fresh = [...wanted].filter((key) => !seat.watches.has(key))
    for (const key of fresh) seat.watches.set(key, watches.listen(key, ({ when, who = null }) => { if (!who || who === seat.userId) again(seat, when) }))
    // one that did not open is not among them any more: the next look asks for it afresh
    const missing = (await Promise.all([...seat.watches].map(([key, one]) => one.ready.then(() => null, () => [key, one])))).filter(Boolean)
    for (const [key, one] of missing) { one.stop(); if (seat.watches.get(key) === one) seat.watches.delete(key) }
    if (missing.length) throw new Error('a watch did not open')
    for (const [key, one] of [...seat.watches]) if (!wanted.has(key)) { one.stop(); seat.watches.delete(key) }
    return fresh.length > 0
  }

  // Asked until everything it rests on is watched where it is now: what changes after that is heard.
  async function settled(seat, look) {
    let out
    for (let i = 0; i < 4; i += 1) {
      const { keys, subject } = await look()
      out = subject
      if (!(await listenTo(seat, keys))) return out
    }
    return out
  }

  async function projectKeys(projectId) {
    const driveId = projectId ? await inTime(() => driveIdOf(projectId)) : null
    return [...new Set([projectId, driveId])].filter(Boolean).map((id) => `project:${id}`).concat(driveId ? `grants:${driveId}` : [])
  }

  async function placeOfSlate(seat) {
    const slate = await settled(seat, async () => {
      const subject = await slateOf(seat.slateId)
      const keys = [`slate:${seat.slateId}`]
      // the owner reads their own slate whatever its sharing and its project say
      seat.gone = !subject
      const own = Boolean(seat.userId && subject?.userId === seat.userId) && ![...seat.members].some((one) => one.whole)
      if (subject && !own) keys.push(`named:${seat.slateId}`, ...(seat.userId ? [`person:${seat.userId}`] : []), ...await projectKeys(subject.projectId))
      seat.own = own
      return { keys, subject: subject ?? null }
    })
    // also asked again by this server's regular pass once what its answers rest on has changed, in case the notice was lost;
    // and by every pass while the slate is gone: one that comes back is not heard (slate-marks.mjs)
    if (regular && slate && !seat.over && !seat.passed) {
      seat.passed = true
      regular.add({ slate, userId: seat.userId, every: () => seat.gone || [...seat.members].some((one) => seat.unmarked.has(one.name)) }, () => again(seat, 'soon')).then((stop) => {
        if (seat.over) stop()
        else seat.unwatch = stop
      }, () => { seat.passed = false })
    }
    return slate
  }

  const placeOfProject = (seat) => settled(seat, async () => ({ keys: [`person:${seat.userId}`, ...await projectKeys(seat.projectId)] }))

  const placeOfPerson = (seat) => settled(seat, async () => {
    const team = await inTime(() => teamOf(seat.userId))
    // what they are given and their team's are heard by name; what a roster gives them is heard as their projects' mark only
    const listed = [...seat.members].flatMap((one) => one.projectIds.map((id) => `project:${id}`))
    return { keys: [`person:${seat.userId}`, `given:${seat.userId}`, ...(team ? [`team:${team}`] : []), ...listed] }
  })

  function seatOf({ slateId = null, projectId = null, userId = null }) {
    const key = JSON.stringify([userId, slateId, projectId])
    let seat = seats.get(key)
    if (!seat) {
      seat = { userId, slateId, projectId, place: slateId ? placeOfSlate : projectId ? placeOfProject : placeOfPerson, members: new Set(), watches: new Map(), turn: null, busy: false, marked: -Infinity, timer: null, over: false, limit: null, own: false, gone: false, unwatch: null, passed: false, heard: 0, settled: false, known: new Map(), unmarked: new Set() }
      seat.close = () => {
        seat.over = true
        seats.delete(key)
        clearTimer(seat.timer)
        clearTimer(seat.limit)
        for (const one of seat.watches.values()) one.stop()
        seat.watches.clear()
        seat.unwatch?.()
        if (!seat.turn) return
        clearTimer(seat.turn.timer)
        lines[seat.turn.line].delete(seat)
        seat.turn.done()
        seat.turn = null
      }
      seats.set(key, seat)
    }
    return seat
  }

  // What is open of a project, or of a person's projects, has no print to compare (regular-pass.mjs): every pass asks it.
  regular?.also?.(() => Promise.all([...seats.values()].filter((seat) => !seat.slateId).map((seat) => again(seat, 'soon'))))

  return {
    /**
     * Keeps something open for userId (null: nobody signed in) honest: end() once ask answers anything but want, and
     * at once when the first question gets no answer (one after that: UNANSWERED_MS).
     * ask(subject, unmarked): unmarked(true) when what it answers rests on something that marks nothing when it ends: it is
     * then asked at every regular pass, until unmarked(false).
     * slateId: ask(slate) with the slate as it is now (null: gone); or projectId; or neither: what they have of projects.
     * name: which question it is: the same name on the same place is asked once for all of them.
     * whole: the slate's owner is asked too (without it, they are in as long as the slate is theirs).
     * projectIds: the projects it lists, when it is what they have of projects.
     * → { ready: over once it was asked after everything it rests on was watched, check(): asks now, leave() }
     */
    keep({ slateId = null, projectId = null, userId = null, name, ask, want = true, whole = false, projectIds = [], end }) {
      const seat = seatOf({ slateId, projectId, userId })
      const one = {
        name, ask, want, whole, projectIds, end, since: null, open: false,
        leave() {
          if (!seat.members.delete(one)) return false
          if (!seat.members.size) seat.close()
          return true
        },
      }
      seat.members.add(one)
      // the owner is asked nothing, until something is open that asks them too: then more is watched
      if (whole && seat.own) doubt(seat)
      // likewise a list with a project nothing open listed before
      if (projectIds.some((id) => !seat.watches.has(`project:${id}`))) doubt(seat)
      const answered = seat.settled && seat.known.get(name) === want
      one.open = answered
      return { ready: answered ? Promise.resolve() : again(seat, 'join'), check: () => (seat.members.has(one) ? again(seat, 'now') : Promise.resolve()), leave: () => { one.leave() } }
    },
    /** What is open now (tests, and one line in the log when asked). */
    size: () => ({ seats: seats.size, watches: watches.size(), waiting: lines.reduce((sum, line) => sum + line.size, 0), working }),
  }
}
