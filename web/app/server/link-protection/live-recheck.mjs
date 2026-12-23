// Access that ends while something is open: a subscription to one slate's comments, chat, agent runs or transcripts, or to a
// project's recipes, asks its rule again whenever something the answer rests on changes, and when its link's end date
// comes, and stops when the answer is no longer the one it was opened with. The collaboration relay's room token ends at
// the link's end date too (common/slate-open-role.mjs guardEnd, collaborator-details.mjs).
// Meteor-free: the wiring is live-recheck-meteor.js.
import { isGuarded } from './guard.mjs'

// setTimeout holds at most about 24.8 days; a later end date is waited for a day at a time.
export const RECHECK_MAX_DELAY_MS = 24 * 3600000

const endOf = (guard) => {
  const at = guard?.expiresAt instanceof Date ? guard.expiresAt.getTime() : guard?.expiresAt ? new Date(guard.expiresAt).getTime() : NaN
  return Number.isFinite(at) ? at : null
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
//   later  the project was marked, which it is for everyone let in too: what a removal changes is heard by itself, so this
//          is only the net under it
export const SOON_MS = 25
export const MARK_REST_MS = 1000
export const LATER_MS = 3000
const LINE = { now: 0, join: 1, soon: 1, mark: 1, later: 2 }

/** Watches shared by everyone who needs them: one of a kind and id, open while anyone listens. */
function createShared(open) {
  const held = new Map()
  return {
    size: () => held.size,
    /** hear(said) at each change from now on. → { ready, stop } */
    listen(key, hear) {
      let one = held.get(key)
      if (!one) {
        one = { hear: new Set(), handle: null }
        one.ready = Promise.resolve().then(() => open(key, (said) => { for (const fn of [...one.hear]) fn(said) }))
          .then((handle) => { one.handle = handle; if (!one.hear.size) handle.stop() })
        one.ready.catch(() => { if (held.get(key) === one) held.delete(key) })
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
 *   slate     where the slate is, whose it is, its sharing's mark, and its end
 *   named     the slate's own sharing rows
 *   person    the person's teams and claims
 *   project   one project or folder: its owner, team, place and mark
 *   grants    a project's grants
 *   given     the grants and projects a person has by name
 *   team      a team's grants and projects
 *   and calls tell({ when: 'now'|'soon'|'mark'|'later', who? }); who: the one person it concerns.
 * readSlate(slateId), driveIdOf(projectId), teamOf(userId): read now. nextEnd(slateId) → the next link end date (ms) or null.
 * regular: regular-pass.mjs. atOnce: how many are asked at the same time.
 */
export function createLiveRecheck({ open, readSlate, driveIdOf = async () => null, teamOf = async () => null, nextEnd = async () => null, regular = null, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, atOnce = 8 }) {
  const seats = new Map()
  const watches = createShared(open)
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
    const at = when === 'mark' ? Math.max(now() + SOON_MS, seat.marked + MARK_REST_MS) : now() + { now: 0, join: 0, soon: SOON_MS, later: LATER_MS }[when]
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
      recheck(seat).catch(() => { for (const one of [...seat.members]) finish(one) }).then(() => {
        seat.busy = false
        working -= 1
        turn.done()
        if (seat.turn?.due) lines[seat.turn.line].add(seat)
        work()
      })
    }
  }

  function finish(one) {
    if (one.leave()) one.end()
  }

  async function recheck(seat) {
    // what is asked for each is read after it came, and after everything its answer rests on is watched
    const { settled: quiet, heard } = seat
    const present = [...seat.members].filter((one) => !quiet || seat.known.get(one.name) !== one.want)
    if (!present.length) return
    const subject = quiet ? await (seat.slateId && readSlate(seat.slateId)) : await seat.place(seat)
    const answers = new Map()
    await Promise.all([...new Map(present.map((one) => [one.name, one.ask]))].map(async ([name, ask]) => {
      try { answers.set(name, await ask(subject)) } catch { /* not known: no */ }
    }))
    if (seat.heard === heard) {
      seat.settled = true
      for (const [name, answer] of answers) seat.known.set(name, answer)
    }
    for (const one of present) if ((answers.get(one.name) ?? false) !== one.want) finish(one)
    if (quiet || seat.over || !seat.slateId) return
    const end = await nextEnd(seat.slateId)
    if (seat.over) return
    clearTimer(seat.timer)
    // a moment after the end, so the rule sees it as ended
    seat.timer = end === null ? null : setTimer(() => { again(seat, 'now') }, Math.min(Math.max(end - now() + 50, 50), RECHECK_MAX_DELAY_MS))
  }

  /** Listens to these, and no longer to what is not among them. → whether any of them is new */
  async function listenTo(seat, keys) {
    if (seat.over) return false
    const wanted = new Set(keys)
    const fresh = [...wanted].filter((key) => !seat.watches.has(key))
    for (const key of fresh) seat.watches.set(key, watches.listen(key, ({ when, who = null }) => { if (!who || who === seat.userId) again(seat, when) }))
    await Promise.all([...seat.watches.values()].map((one) => one.ready))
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
    const driveId = projectId ? await driveIdOf(projectId) : null
    return [...new Set([projectId, driveId])].filter(Boolean).map((id) => `project:${id}`).concat(driveId ? `grants:${driveId}` : [])
  }

  async function placeOfSlate(seat) {
    const slate = await settled(seat, async () => {
      const subject = await readSlate(seat.slateId)
      const keys = [`slate:${seat.slateId}`]
      // the owner reads their own slate whatever its sharing and its project say
      const own = Boolean(seat.userId && subject?.userId === seat.userId) && ![...seat.members].some((one) => one.whole)
      if (subject && !own) keys.push(`named:${seat.slateId}`, ...(seat.userId ? [`person:${seat.userId}`] : []), ...await projectKeys(subject.projectId))
      seat.own = own
      return { keys, subject: subject ?? null }
    })
    // on a school's slate, also asked again by this server's regular pass, in case the notice of a change was lost
    const place = slate && !seat.own ? `${slate.projectId || ''} ${slate.userId || ''}` : null
    if (regular && place !== seat.regularAt) {
      seat.unwatch?.()
      seat.unwatch = null
      seat.regularAt = place
      if (place !== null) {
        regular.add({ slate, userId: seat.userId }, () => again(seat, 'soon')).then((stop) => {
          if (seat.over || seat.regularAt !== place) stop()
          else seat.unwatch = stop
        }, () => {})
      }
    }
    return slate
  }

  const placeOfProject = (seat) => settled(seat, async () => ({ keys: [`person:${seat.userId}`, ...await projectKeys(seat.projectId)] }))

  const placeOfPerson = (seat) => settled(seat, async () => {
    const team = await teamOf(seat.userId)
    // what they are given and their team's are heard by name; what a roster gives them is heard as their projects' mark only
    const listed = [...seat.members].flatMap((one) => one.projectIds.map((id) => `project:${id}`))
    return { keys: [`person:${seat.userId}`, `given:${seat.userId}`, ...(team ? [`team:${team}`] : []), ...listed] }
  })

  function seatOf({ slateId = null, projectId = null, userId = null }) {
    const key = JSON.stringify([userId, slateId, projectId])
    let seat = seats.get(key)
    if (!seat) {
      seat = { userId, slateId, projectId, place: slateId ? placeOfSlate : projectId ? placeOfProject : placeOfPerson, members: new Set(), watches: new Map(), turn: null, busy: false, marked: -Infinity, timer: null, over: false, own: false, unwatch: null, regularAt: null, heard: 0, settled: false, known: new Map() }
      seat.close = () => {
        seat.over = true
        seats.delete(key)
        clearTimer(seat.timer)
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

  return {
    /**
     * Keeps something open for userId (null: nobody signed in) honest: end() once ask answers anything but want.
     * slateId: ask(slate) with the slate as it is now (null: gone); or projectId; or neither: what they have of projects.
     * name: which question it is: the same name on the same place is asked once for all of them.
     * whole: the slate's owner is asked too (without it, they are in as long as the slate is theirs).
     * projectIds: the projects it lists, when it is what they have of projects.
     * → { ready: over once it was asked after everything it rests on was watched, check(): asks now, leave() }
     */
    keep({ slateId = null, projectId = null, userId = null, name, ask, want = true, whole = false, projectIds = [], end }) {
      const seat = seatOf({ slateId, projectId, userId })
      const one = {
        name, ask, want, whole, projectIds, end,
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
      return { ready: answered ? Promise.resolve() : again(seat, 'join'), check: () => (seat.members.has(one) ? again(seat, 'now') : Promise.resolve()), leave: () => { one.leave() } }
    },
    /** What is open now (tests, and one line in the log when asked). */
    size: () => ({ seats: seats.size, watches: watches.size(), waiting: lines.reduce((sum, line) => sum + line.size, 0), working }),
  }
}
