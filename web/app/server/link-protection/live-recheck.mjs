// Access that ends while something is open: a subscription to one slate's comments, chat, agent runs or transcripts, or to a
// project's recipes, asks its rule again whenever something the answer rests on changes, and when its link's end date
// comes, and stops when the answer is no longer the one it was opened with. The collaboration relay's room token ends at
// the link's end date too (common/slate-open-role.mjs guardEnd, collaborator-details.mjs).
// Meteor-free: the wiring is live-recheck-meteor.js.
import { isGuarded } from './guard.mjs'

// setTimeout holds at most about 24.8 days; a later end date is waited for a day at a time.
export const RECHECK_MAX_DELAY_MS = 24 * 3600000

// A question that cannot be read, or that never comes back, is not a no. What was open stays, is asked again this soon, and
// ends when no whole answer has come in UNANSWERED_MS of asking: from when the question is sent, and without the time it
// stands in line to be asked again while others are answered, as long as that is not more than MOST_MS in all. Whoever only
// stands in line ends once nobody at all has had an answer for UNANSWERED_MS. Nothing is opened on it.
export const ASK_AGAIN_MS = 2000
export const UNANSWERED_MS = 30000
export const MOST_MS = 60000
// one read is waited for this long, then it counts as unanswered
export const ANSWER_MS = 10000
// and after this long the others who wait to be asked no longer wait for it: while reads are slow more are asked at once,
// up to AT_MOST. (Every read takes one of the server's connections to the database, 100 of them, and a question reads a few
// things at a time: more questions than these would only wait for one, and all of them longer.)
export const HOLD_MS = 250
export const AT_MOST = 24
// a regular pass whose rows could not be read is tried again this soon
export const PASS_AGAIN_MS = 10000
// and reads no more than these together
const SEATS_TOGETHER = 250
const PROJECTS_TOGETHER = 2000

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
 * regular: regular-pass.mjs. prints([{ userId, projectIds }]) → a Map of each to what its answers rest on, as text to compare
 * (projects/project-prints.mjs): the pass asks what is open of projects only where that changed; without it, all of them.
 * answers(): one small read of its own, which says whether the database is there when the prints could not be read.
 * atOnce: how many are asked at the same time while reads are quick; atMost: how many however slow they are.
 * Every one of these may fail or never come back: ANSWER_MS is the limit of each, on its own.
 */
export function createLiveRecheck({ open, readSlate, driveIdOf = async () => null, teamOf = async () => null, nextEnd = async () => null, regular = null, prints = null, answers = async () => true, setTimer = setTimeout, clearTimer = clearTimeout, now = Date.now, atOnce = 8, atMost = AT_MOST }) {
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
  let asking = 0
  let answeredAt = -Infinity // when someone's question was answered last, or the first was sent after none were being asked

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

  // What was opened later at a seat is asked about at the next regular pass, and alone where what the pass reads is as it
  // was (same) and every answer there stands. → a promise, as again
  function askNew(seat, same) {
    const names = [...seat.news]
    seat.news.clear()
    if (!same || !names.length || !seat.settled || seat.gone || seat.unmarked.size) return again(seat, 'soon')
    // (one that is being asked just now is asked afresh)
    seat.heard += 1
    for (const name of names) seat.known.delete(name)
    return again(seat, 'join')
  }

  function due(seat) {
    seat.turn.due = true
    if (!seat.busy) standInLine(seat)
    work()
  }

  function standInLine(seat) {
    lines[seat.turn.line].add(seat)
    seat.lined = now()
    limit(seat)
  }

  function work() {
    while (working < atOnce && asking < atMost) {
      const line = lines.find((one) => one.size)
      if (!line) return
      const [seat] = line
      line.delete(seat)
      const { turn } = seat
      seat.turn = null
      seat.busy = true
      for (const one of seat.members) if (one.since !== null) one.since += waited(seat)
      seat.lined = null
      limit(seat)
      if (turn.marked) seat.marked = now()
      working += 1
      if (!asking) answeredAt = now()
      asking += 1
      let hold = null
      const free = () => { if (hold === null) return; clearTimer(hold); hold = null; working -= 1 }
      hold = setTimer(() => { free(); work() }, HOLD_MS)
      recheck(seat).catch(() => { for (const one of [...seat.members]) finish(one) }).then(() => {
        seat.busy = false
        asking -= 1
        free()
        turn.done()
        if (seat.turn?.due) standInLine(seat)
        work()
      })
    }
  }

  function finish(one) {
    if (one.leave()) one.end()
  }

  // How long a seat that stands in line has stood there while others were answered.
  const waited = (seat) => (seat.lined === null ? 0 : Math.max(answeredAt - seat.lined, 0))

  // When one has had no whole answer for too long (Infinity: it waits for none). since: when it was asked, later by the time
  // it waited in line after that; first: when it was asked at first.
  function overAt(seat, one) {
    if (one.since !== null) return Math.min(one.since + waited(seat) + UNANSWERED_MS, one.first + MOST_MS)
    return seat.lined === null ? Infinity : Math.max(seat.lined, answeredAt) + UNANSWERED_MS
  }

  // Ends those, whatever is still being waited for.
  function overdue(seat) {
    seat.limit = null
    for (const one of [...seat.members]) if (overAt(seat, one) <= now()) finish(one)
    limit(seat)
  }

  function limit(seat) {
    clearTimer(seat.limit)
    seat.limit = null
    const at = Math.min(...[...seat.members].map((one) => overAt(seat, one)))
    if (!seat.over && at < Infinity) seat.limit = setTimer(() => overdue(seat), Math.max(at - now(), 0))
  }

  async function recheck(seat) {
    // what is asked for each is read after it came, and after everything its answer rests on is watched
    const { settled: quiet, heard } = seat
    const present = [...seat.members].filter((one) => !quiet || seat.known.get(one.name) !== one.want)
    // the others came while the answer that stands was on its way: it is theirs too, as it is for one that opens after it
    for (const one of seat.members) if (!present.includes(one)) one.open = true
    if (!present.length) return
    for (const one of present) if (one.since === null) { one.since = now(); one.first = one.since }
    if (!seat.limit) limit(seat)
    const answers = new Map()
    let whole = true
    try {
      const subject = quiet ? await (seat.slateId && slateOf(seat.slateId)) : await seat.place(seat)
      await Promise.all([...new Map(present.map((one) => [one.name, one.ask]))].map(async ([name, ask]) => {
        let late = false // what an answer says after its time counts for nothing: another was asked for since
        const unmarked = (yes) => { if (late) return; if (yes) seat.unmarked.add(name); else seat.unmarked.delete(name) }
        try { answers.set(name, await inTime(() => ask(subject, unmarked))) } catch { return } finally { late = true } // not known: asked again
        answeredAt = now()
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
      regular.add({ slate, userId: seat.userId, every: () => seat.gone || [...seat.members].some((one) => seat.unmarked.has(one.name)) || seat.news.size > 0 }, (same) => askNew(seat, same)).then((stop) => {
        if (seat.over) stop()
        else seat.unwatch = stop
      }, () => { seat.passed = false })
    }
    return slate
  }

  // What is open of a project, or of a person's projects: its projects, and what their answers rested on when it was read
  // last (seat.rests). That is kept only where everything there is asked after the reading: so a change before the reading is
  // in the answers, and one after it shows at the next pass.
  const projectsOf = (seat) => [...new Set(seat.projectId ? [seat.projectId] : [...seat.members].flatMap((one) => one.projectIds))]

  /** Reads the prints of these seats. → { found: a Map of each that was read to { print, of: its projects }, error: why the others were not, or null } */
  async function readPrints(list) {
    const parts = []
    let size = Infinity
    for (const seat of list) {
      const projectIds = projectsOf(seat)
      if (size + projectIds.length > PROJECTS_TOGETHER || parts.at(-1).length >= SEATS_TOGETHER) { parts.push([]); size = 0 }
      parts.at(-1).push({ seat, userId: seat.userId, projectIds })
      size += projectIds.length
    }
    const found = new Map()
    const began = now()
    let error = null
    for (const part of parts) {
      try {
        const read = await inTime(() => prints(part)) // eslint-disable-line no-await-in-loop
        for (const one of part) found.set(one.seat, { print: read.get(one) ?? null, of: new Set(one.projectIds) })
      } catch (failure) {
        error = failure
        // the others are read all the same, unless each would be waited for as long
        if (now() - began >= ANSWER_MS) break
      }
    }
    return { found, error }
  }

  // Those that open while others are being read are read together, right after them.
  let toRead = []
  let reading = false
  async function readNext() {
    reading = true
    while (toRead.length) {
      const some = toRead
      toRead = []
      const { found } = await readPrints([...new Set(some.map(({ seat }) => seat))]) // eslint-disable-line no-await-in-loop
      // (of one that was not read nothing is known: the next pass asks it)
      for (const { seat, done } of some) done(found.get(seat) ?? null)
    }
    reading = false
  }
  /** Has the seat's projects read, unless they are, or are being read. → a promise of { print, of }, null when that failed */
  function printed(seat) {
    if (!prints || !regular || seat.over) return null
    const projectIds = projectsOf(seat)
    const has = (one) => Boolean(one) && projectIds.every((id) => one.of.has(id))
    if (has(seat.rests)) return null
    if (has(seat.reads)) return seat.reads.over
    const one = { seat, of: new Set(projectIds) }
    one.over = new Promise((done) => { one.done = done })
    seat.reads = one
    toRead.push(one)
    if (!reading) readNext()
    return one.over
  }
  /** Before everything of a seat is asked. */
  async function readBefore(seat) {
    const over = printed(seat)
    const { reads } = seat
    const rests = await over
    if (rests) seat.rests = rests
    if (seat.reads === reads) seat.reads = null
  }

  const placeOfProject = async (seat) => {
    await Promise.all([settled(seat, async () => ({ keys: [`person:${seat.userId}`, ...await projectKeys(seat.projectId)] })), readBefore(seat)])
  }

  const placeOfPerson = async (seat) => {
    await Promise.all([settled(seat, () => listKeys(seat)), readBefore(seat)])
  }

  // Their place in a team and their claims there are theirs alone: heard as the person's own.
  const placeInTeam = async (seat) => {
    await Promise.all([settled(seat, async () => ({ keys: [`person:${seat.userId}`] })), readBefore(seat)])
  }

  async function listKeys(seat) {
    const team = await inTime(() => teamOf(seat.userId))
    // what they are given and their team's are heard by name; what a roster gives them is heard as their projects' mark only
    const listed = [...seat.members].flatMap((one) => one.projectIds.map((id) => `project:${id}`))
    return { keys: [`person:${seat.userId}`, `given:${seat.userId}`, ...(team ? [`team:${team}`] : []), ...listed] }
  }

  function seatOf({ slateId = null, projectId = null, teamId = null, userId = null }) {
    const key = JSON.stringify([userId, slateId, projectId, teamId])
    let seat = seats.get(key)
    if (!seat) {
      seat = { userId, slateId, projectId, place: slateId ? placeOfSlate : projectId ? placeOfProject : teamId ? placeInTeam : placeOfPerson, members: new Set(), watches: new Map(), turn: null, busy: false, lined: null, marked: -Infinity, timer: null, over: false, limit: null, own: false, gone: false, unwatch: null, passed: false, heard: 0, settled: false, known: new Map(), unmarked: new Set(), rests: null, reads: null, unread: 0, news: new Set() }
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

  // The regular pass for what is open of projects (regular-pass.mjs has the slates'): what they all rest on is read together,
  // and those are asked for whom it changed. What cannot be read is tried again soon. While the database is away nobody is
  // asked: no question would be answered either. When it is there, and what someone's rest on could not be read twice in a
  // row, they are asked themselves, as after a notice: who may stay stays, and a question without an answer ends as any does.
  let passing = false
  let passAgain = null
  async function passProjects() {
    const open = [...seats.values()].filter((seat) => !seat.slateId)
    if (passing || !open.length) return
    clearTimer(passAgain)
    passAgain = null
    passing = true
    let found = null
    let error = null
    let there = true
    try {
      if (prints) ({ found, error } = await readPrints(open))
      if (error) there = await inTime(answers).then(() => true, () => false)
    } finally { passing = false }
    if (error) passAgain = setTimer(() => { passProjects().catch(() => {}) }, PASS_AGAIN_MS)
    const same = new Set()
    const toAsk = open.filter((seat) => {
      if (seat.over) return false
      if (!found) return true
      const rests = found.get(seat)
      if (!rests) {
        if (there) seat.unread += 1
        if (seat.unread < 2) return false
        seat.unread = 0
        return true
      }
      const was = seat.rests
      seat.rests = rests
      seat.unread = 0
      if (was?.print === rests.print) same.add(seat)
      return was?.print !== rests.print || [...seat.members].some(({ name }) => seat.unmarked.has(name)) || seat.news.size > 0
    })
    await Promise.all(toAsk.map((seat) => askNew(seat, same.has(seat))))
    if (error) throw error
  }
  regular?.also?.(passProjects)

  return {
    /**
     * Keeps something open for userId (null: nobody signed in) honest: end() once ask answers anything but want, and
     * at once when the first question gets no answer (one after that: UNANSWERED_MS).
     * ask(subject, unmarked): unmarked(true) when what it answers rests on something that marks nothing when it ends: it is
     * then asked at every regular pass, until unmarked(false).
     * slateId: ask(slate) with the slate as it is now (null: gone); or projectId; or teamId: their place in that team; or
     * none of these: what they have of projects.
     * name: which question it is: the same name on the same place is asked once for all of them.
     * whole: the slate's owner is asked too (without it, they are in as long as the slate is theirs).
     * projectIds: the projects it lists, when it is what they have of projects.
     * → { ready: over once it was asked after everything it rests on was watched, check(): asks now, leave() }
     */
    keep({ slateId = null, projectId = null, teamId = null, userId = null, name, ask, want = true, whole = false, projectIds = [], end }) {
      const seat = seatOf({ slateId, projectId, teamId, userId })
      const one = {
        name, ask, want, whole, projectIds, end, since: null, first: null, open: false,
        leave() {
          if (!seat.members.delete(one)) return false
          if (!seat.members.size) seat.close()
          return true
        },
      }
      const isNew = ![...seat.members].some((other) => other.name === name && other.want === want)
      seat.members.add(one)
      // read from now on, together with everyone else's who open now, not when their turn to be asked comes
      const reads = slateId ? null : printed(seat)
      // something opened later than the others here is asked about at the next pass, once (askNew)
      if (isNew && (slateId ? seat.unwatch : !reads && seat.rests)) seat.news.add(name)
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
