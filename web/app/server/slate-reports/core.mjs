// Reports of a slate, the queue a person works through, and what they decide. No Meteor: injected stores, tested over
// in-memory ones (scripts/slate-reports.test.mjs). The design and what was thought through: docs/slate-reports.md.
//
// report(principal, { key, projectKey, presenting, reason, note, child, block }, { address })
//   whoever can open the slate (or its published presentation) now, a guest too; not its owner or their team, except in a
//   team that holds classes. One open report a person a slate (and one for all the guests at an address). Blocking its owner is part of it.
// queue(input)          a slate put before the administrators with no report (the place for an automatic check). It never
//   hides anything.
// list, open, decide    the administrators' tab: Restore, Remove, Remove and suspend the account.
// forTeacher, teacherDecide   a class's teacher, for the slates of the classes they teach.
// closed(principal, …)  what the page of a slate that is being checked says, to whom.
//
// Hidden: the slate is moved out of the slates collection into the trash's store, its row marked checking
// (trash/core.mjs), so every door is closed at once and nothing of it is lost.
//
// Rows. slateReports: { _id, slateId, ownerId, userId, guest, addressHash, networkHash, reason, note, child, at, revision,
//   status: 'open'|'resolved', outcome, resolvedAt }. slateReportCases, one a slate (_id: its id):
//   { shareId, name, ownerId, classId, teacherIds, status: 'open'|'closed', hidden: null|'checking'|'removed', why, urgent,
//     child, open, firstAt, lastAt, again, automatic, restoredAt, restoredRevision, decision, history, teacher, toldAt (the
//     administrators' one alert was taken), tellWaits (it waits for the joined message), filesDue (its files are
//     looked at then), aside: [{ from, to }] (a removed slate's files, out of reach until it is back or gone) and asked (files.mjs) }.
// slateReportState, two rows written by compare and set (change): 'closes' { rows: who closed a slate by saying a child is
//   at risk, in the last day }, 'alerts' { sent: when the last single alerts went, joinedAt }.
import {
  CHECKING, CHILD_CLOSES, DEFAULT_SLATE_REPORTS, OWNER_REASONS, REPORT_NOTE_MAX, SLATE_DECISIONS, independentReporters, isUrgent, readSlateReport, reportCounts, reporterWords,
} from '../../imports/api/common/slate-reports/model.mjs'

const HOUR = 3600_000
const DAY = 24 * HOUR
const problem = (status, code, message, details) => Object.assign(new Error(message), { status, code, ...(details && { details }) })
const NOT_HERE = 'That slate is not open to you, or it no longer exists.'
const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
const nameOf = (slate) => String(slate?.options?.name || 'Untitled slate').slice(0, 200)
const revisionOf = (slate) => slate?.revision ?? null
/** What a case is called once its slate is gone for good: a slate's name is its owner's, and goes with it. */
export const GONE_NAME = 'A deleted slate'
/** Alerts of one slate each that go out in any hour; what comes after them is counted in one joined message an hour. */
export const ALERTS_AN_HOUR = 3
// a single alert that is being sent now is not in the joined message too; one whose server stopped is, after this long
const SENDING_MS = 2 * 60_000
const openToAll = (slate) => Boolean(slate?.options?.isPublic || slate?.options?.isUnlisted)

/**
 * deps: reports, cases, state (raw collections), trash (trash/core.mjs), blocks (blocks/core.mjs), newId, now, config, on(),
 *   openSlate(principal, { key, projectKey, presenting, inPage }) → the slate this person can open now, or null
 *   openChecked(principal, { key, projectKey, presenting, inPage }) → { row, opens } of a checked slate's row, or null
 *   findSlate(slateId) → the slate as it is now, or null
 *   isAdministrator(userId), accountsOf(ids) → Map(id → { createdAt, isAnonymous, isDisabled, confirmed, orgIds, domain,
 *     student, name, email }), sameTeam(userId, slate) → in the slate's team, or its owner's
 *   classOf(slate) → { classId, name, teacherIds } or null; teaches(userId, classId), inClass(userId, classId)
 *   takeReport({ userId, address }) → throws when the day's limit is reached; hashes(address) → { addressHash, networkHash }
 *   confirmHarmful({ slate, note }) → whether an automatic check agrees that a public slate is harmful
 *   library.hide({ slateId, shareId, ownerId }) / library.show({ slateId })   what its owner published from it
 *   settleFiles({ slateId, shareId }) → the time to look again (ms), or null when nothing is left to do: the stored files only
 *     this slate used are out of reach while it is removed, back when it is, and deleted when it is gone (files.mjs)
 *   trashSlate(slate, by)   a teacher's Delete: into the trash, as everywhere else
 *   suspend(userId), reinstate(userId)
 *   tellAdministrators({ slateId, name, reason, child, why, again }) one slate; tellJoined({ total, closed, child }) how many
 *     more; both throw when nobody was told. tellOwner({ userId, name, kind, reason, message }),
 *   tellTeachers({ teacherIds, name, className, hidden, fromClass }): fromClass, whether who reported it is in that class
 *   canReply(userId) → whether our email reaches this owner and their answer reaches us
 *   picture(slate) → an SVG text or null, without its photos; attached(slate, keys set aside) → what is on it
 *   beside the drawing (attached.mjs);
 *   words(slate) → every word on it, also what is not seen
 */
export function createSlateReports(deps) {
  const {
    reports, cases, state, trash, blocks, newId, now = Date.now, config = DEFAULT_SLATE_REPORTS, on = () => false,
    openSlate, openChecked = async () => null, findSlate, isAdministrator = async () => false, accountsOf, sameTeam = async () => false,
    classOf = async () => null, teaches = async () => false, inClass = async () => false, takeReport = async () => {}, hashes = async () => ({ addressHash: null, networkHash: null }),
    confirmHarmful = async () => false, library = { hide: async () => {}, show: async () => {} }, settleFiles = async () => null, trashSlate, suspend = async () => false, reinstate = async () => false,
    tellAdministrators = async () => {}, tellJoined = async () => {}, tellOwner = async () => {}, tellTeachers = async () => {}, canReply = async () => false, picture = async () => null, attached = () => ({ files: [], more: 0, closed: 0, inside: 0 }), words = async () => '',
    log = console,
  } = deps
  const at = () => new Date(now())
  // telling somebody never fails what was decided
  const quietly = async (what, fn) => { try { await fn() } catch (error) { log.error?.(`[slate-reports] ${what}`, error?.message) } }
  const requireOn = () => { if (!on()) throw problem(404, 'not_available', 'Reporting is not turned on here.') }
  const requireAdministrator = async (principal) => {
    if (!principal?.userId || !(await isAdministrator(principal.userId))) throw problem(403, 'administrator_required', 'Only an administrator of this server does this.')
  }

  /**
   * Change one row of state as it was read, or not at all: make(row) → what to set, or null to leave it. Servers and
   * reports that come at once take turns, so a limit is never passed by two that read it together. → whether it was set
   */
  async function change(_id, make) {
    for (let turn = 0; turn < 25; turn += 1) {
      const before = await state.findOne({ _id })
      const set = make(before || {})
      if (!set) return false
      try {
        if (!before) {
          await state.insertOne({ _id, ...set, rev: 1 })
          return true
        }
        if ((await state.updateOne({ _id, rev: before.rev }, { $set: { ...set, rev: before.rev + 1 } }))?.matchedCount) return true
      } catch (error) {
        if (error?.code !== 11000) throw error
      }
    }
    return false
  }

  // Whether this person may report this slate, and why not. null: they may.
  async function refusal(principal, slate) {
    if (slate.options?.learn) return problem(409, 'course', 'This slate is part of a course. Report the course on its own page.')
    if (!slate.userId) return problem(409, 'nobodys', 'This slate is part of Slatebox. Tell us what is wrong through Feedback instead.')
    if (slate.userId === principal.userId) return problem(409, 'own_slate', 'This is your own slate.')
    if (await sameTeam(principal.userId, slate) && !(await classOf(slate))?.classId && !(await studentsOf([principal.userId, slate.userId])))
      return problem(409, 'own_team', 'This slate belongs to your own team. Talk to its owner.')
    return null
  }
  const studentsOf = async (ids) => [...(await accountsOf(ids)).values()].some((one) => one.student)

  /** Whether the form opens here, and what it offers: { report, block, klass }. Nobody learns more than a yes or no. */
  async function may(principal, input = {}) {
    if (!on() || !principal?.userId) return { report: on(), block: on(), klass: false }
    const slate = await openSlate(principal, input)
    if (!slate || await refusal(principal, slate)) return { report: false, block: false, klass: false }
    const klass = Boolean((await classOf(slate))?.teacherIds?.some((id) => id !== slate.userId))
    return { report: true, block: !(await blocks.together(principal.userId, slate.userId)), klass }
  }

  async function report(principal, input = {}, { address = null } = {}) {
    requireOn()
    if (!principal?.userId) throw problem(401, 'unauthorized', 'Open the slate first, then report it.')
    const read = readSlateReport(input)
    if (!read.ok) throw problem(400, 'invalid_request', read.message, { field: read.field })
    const slate = await openSlate(principal, input)
    if (!slate) throw problem(404, 'not_found', NOT_HERE)
    const refused = await refusal(principal, slate)
    if (refused) throw refused
    const klass = await classOf(slate)
    const teacherIds = (klass?.teacherIds || []).filter((id) => id !== slate.userId && id !== principal.userId)
    const answer = { reported: true, blocked: false, klass: teacherIds.length > 0 }
    const { addressHash, networkHash } = address ? await hashes(address) : { addressHash: null, networkHash: null }
    // one open report a person a slate, and one from an address for all its guests; a more serious one is never left out
    const before = await reports.find({ slateId: slate._id, status: 'open', $or: [{ userId: principal.userId }, ...(principal.kind === 'guest' && addressHash ? [{ addressHash, guest: true }] : [])] }).toArray()
    const already = before.some((one) => weight(one) >= weight(read))
    let row = null
    if (!already) {
      // (a child at risk is never turned away because others at that address, a school's say, used up its day)
      await takeReport({ userId: principal.userId, address: read.child ? null : address })
      row = {
        _id: newId(), slateId: slate._id, ownerId: slate.userId, userId: principal.userId, guest: principal.kind === 'guest', addressHash, networkHash,
        reason: read.reason, note: read.note, child: read.child, at: at(), revision: revisionOf(slate), status: 'open',
      }
      await reports.insertOne(row)
    }
    // the block after the report: it closes the slate for this person
    if (read.block) answer.blocked = await blocks.block(principal.userId, slate.userId, { shareId: slate.shareId, name: nameOf(slate) })
    if (row) await weigh(slate, row, klass, teacherIds)
    return answer
  }

  const weight = (one) => (one.child ? 2 : isUrgent(one.reason) ? 1 : 0)

  // The case of a slate: made with the first report, opened again by a later one.
  async function openCase(slate, { klass = null, teacherIds = [], urgent = false, child = false, automatic = null }) {
    const before = await cases.findOne({ _id: slate._id })
    const open = await reports.countDocuments({ slateId: slate._id, status: 'open' })
    const fresh = !before || before.status === 'closed'
    // (a teacher's own report, or an automatic look, names no teacher: what pupils reported before stays on the teacher's list)
    const earlier = !fresh && before.classId === (klass?.classId || null) ? before.teacherIds || [] : []
    const set = {
      shareId: slate.shareId || null, name: nameOf(slate), ownerId: slate.userId, orgId: slate.orgId || null, projectId: slate.projectId || null,
      classId: klass?.classId || null, className: klass?.name || null, teacherIds: [...new Set([...earlier, ...teacherIds])], status: 'open', open, lastAt: at(),
      urgent: urgent || (!fresh && before.urgent === true), child: child || (!fresh && before.child === true),
      ...(automatic && { automatic }),
      ...(fresh && { firstAt: at(), teacher: null, again: before?.decision?.action === 'restore', ...(!automatic && { automatic: null }) }),
    }
    // two first reports at once: the second finds the first one's case, and never opens again what the first one closed
    const write = () => cases.updateOne({ _id: slate._id }, { $set: set, $setOnInsert: { hidden: null, why: null, toldAt: null, tellWaits: false } }, { upsert: true })
    try { await write() } catch (error) { if (error?.code !== 11000) throw error; await write() }
    return { ...before, ...set, _id: slate._id }
  }

  async function weigh(slate, row, klass, teacherIds) {
    const known = await openCase(slate, { klass, teacherIds, urgent: isUrgent(row.reason), child: row.child })
    const verdict = known.hidden ? null : await whyHide(slate, row, known)
    const hidden = verdict ? await hide(slate, known, verdict) : false
    if (isUrgent(row.reason) || hidden) {
      await alertOnce({ slateId: slate._id, name: nameOf(slate), reason: row.reason, child: row.child, why: hidden ? verdict : null, again: known.again === true })
    }
    if (teacherIds.length) await quietly('teachers', async () => tellTeachers({ slateId: slate._id, teacherIds, name: nameOf(slate), className: klass?.name || '', hidden, fromClass: await inClass(row.userId, klass?.classId) }))
  }

  /**
   * The administrators' one alert about a slate that waits: at once while fewer than ALERTS_AN_HOUR went out in the last
   * hour, in the joined message after that (flushAlerts). It is marked as waiting before it is sent and unmarked after, so
   * one that fails, or whose server stops, is in the joined message. The queue has every report either way.
   */
  async function alertOnce(input) {
    await quietly('administrators', async () => {
      const mine = await cases.updateOne({ _id: input.slateId, status: 'open', toldAt: null }, { $set: { toldAt: at(), tellWaits: true } })
      if (!mine?.matchedCount) return
      const single = await change('alerts', ({ sent = [] }) => {
        const lately = sent.filter((one) => one > now() - HOUR)
        return lately.length < ALERTS_AN_HOUR ? { sent: [...lately, now()] } : null
      })
      if (!single) return
      await tellAdministrators(input)
      await cases.updateOne({ _id: input.slateId }, { $set: { tellWaits: false } })
    })
  }

  /** The joined message: how many more slates wait since the single alerts stopped. One an hour at most. → what it said, or null */
  async function flushAlerts() {
    if (!on()) return null
    const late = { status: 'open', tellWaits: true, toldAt: { $lt: new Date(now() - SENDING_MS) } }
    const rows = await cases.find(late, { projection: { hidden: 1, child: 1 } }).toArray()
    if (!rows.length) return null
    let last = 0
    if (!await change('alerts', ({ joinedAt = 0 }) => { last = joinedAt; return joinedAt > now() - HOUR ? null : { joinedAt: now() } })) return null
    const said = { total: rows.length, closed: rows.filter((one) => one.hidden === 'checking').length, child: rows.filter((one) => one.child).length }
    try {
      await tellJoined(said)
    } catch (error) {
      // nobody was told: they go on waiting, and the next look tries again
      await change('alerts', () => ({ joinedAt: last }))
      throw error
    }
    await cases.updateMany({ _id: { $in: rows.map((one) => one._id) } }, { $set: { tellWaits: false } })
    return said
  }

  /** Whether the reports so far hide this slate now, and why: 'child', 'reports', 'confirmed' or null. */
  async function whyHide(slate, row, known) {
    const restoredAt = known.restoredAt ? new Date(known.restoredAt).getTime() : 0
    const lately = restoredAt > 0 && now() - restoredAt < config.quietDays * DAY
    // a person looked at it as it is now: nothing hides it by itself for a while, the queue shows it first instead
    if (lately && known.restoredRevision === revisionOf(slate)) return null
    const open = (await reports.find({ slateId: slate._id, status: 'open' }).toArray()).filter((one) => new Date(one.at).getTime() >= restoredAt)
    const accounts = await withTurnedDown(open.map((one) => one.userId))
    const counted = reportCounts(accounts.get(row.userId), row.at, config)
    if (row.child && config.childHides !== 'nobody' && (counted || (config.childHides === 'anyone' && !lately)) && await mayClose(slate, row, counted)) return 'child'
    if (independentReporters(open.map((one) => ({ ...one, account: accounts.get(one.userId) || null })), { now: now(), since: restoredAt, config }) >= config.hideReporters) return 'reports'
    if (row.reason === 'harmful' && counted && openToAll(slate)) {
      let harmful = false
      try { harmful = Boolean(await confirmHarmful({ slate, note: row.note })) } catch { harmful = false }
      if (harmful) return 'confirmed'
    }
    return null
  }

  /**
   * One report that a child is at risk closes a slate by itself, but nobody closes many that way (CHILD_CLOSES): an account
   * that counts, two slates in 24 hours and one of the same owner; a guest or an account that does not count, one, one of
   * the same owner whoever says it, one from an address or its network, and childHidesADay on the whole server. The place is
   * taken here in one write. A report past the limit goes to the top of the queue and closes nothing.
   */
  const mayClose = (slate, row, counted) => change('closes', ({ rows = [] }) => {
    const today = rows.filter((one) => one.at > now() - DAY)
    const mine = today.filter((one) => one.userId === row.userId)
    if (mine.filter((one) => one.ownerId === slate.userId).length >= CHILD_CLOSES.sameOwner) return null
    if (counted) {
      if (mine.length >= CHILD_CLOSES.aDay) return null
    } else {
      const others = today.filter((one) => !one.counted)
      const same = (one) => one.ownerId === slate.userId || (row.addressHash && one.addressHash === row.addressHash) || (row.networkHash && one.networkHash === row.networkHash)
      if (mine.length || others.some(same) || others.length >= config.childHidesADay) return null
    }
    return { rows: [...today, { userId: row.userId, ownerId: slate.userId, counted, at: now(), ...(!counted && { addressHash: row.addressHash, networkHash: row.networkHash }) }] }
  })

  async function withTurnedDown(ids) {
    const unique = [...new Set(ids.filter(Boolean))]
    const accounts = await accountsOf(unique)
    const since = new Date(now() - config.turnedDownDays * DAY)
    for (const id of unique) {
      const account = accounts.get(id)
      if (account) account.turnedDown = await reports.countDocuments({ userId: id, status: 'resolved', outcome: 'restored', resolvedAt: { $gt: since } })
    }
    return accounts
  }

  // Closed at every door, with nothing lost: out of the slates collection, waiting in the trash's store (trash/core.mjs).
  async function hide(slate, known, why) {
    const moved = (await trash.put({ _id: slate._id }, { checking: { state: 'checking' } })) || (await trash.take(slate._id))
    if (!moved) return false
    await cases.updateOne({ _id: slate._id }, { $set: { hidden: 'checking', why, hiddenAt: at() } })
    await quietly('library', () => library.hide({ slateId: slate._id, shareId: slate.shareId, ownerId: slate.userId }))
    await quietly('owner', () => tellOwner({ userId: slate.userId, slateId: slate._id, name: known.name || nameOf(slate), kind: 'hidden' }))
    return true
  }

  /**
   * A slate put before the administrators with no report: the place for a check that reads public slates by itself. It
   * never hides one, however sure it is: a person decides. → whether it is in the queue.
   */
  async function queue({ slateId, why, urgent = false } = {}) {
    if (!on() || !isId(slateId)) return false
    const slate = await findSlate(slateId)
    if (!slate?.userId || !slate.options?.isPublic) return false
    await openCase(slate, { klass: await classOf(slate), teacherIds: [], urgent, automatic: { why: String(why || '').slice(0, 300), at: at() } })
    if (urgent) await alertOnce({ slateId, name: nameOf(slate), reason: null, child: false, why: null, again: false })
    return true
  }

  // A case as the administrators' tab shows it. Reporters by kind only, never a name or an address.
  async function shown(one, { accounts, rows }) {
    const owner = accounts.get(one.ownerId)
    return {
      slateId: one._id, shareId: one.shareId, name: one.name, status: one.status, hidden: one.hidden || null, why: one.why || null,
      urgent: one.urgent === true, child: one.child === true, again: one.again === true, className: one.className || null,
      automatic: one.automatic?.why || null, firstAt: iso(one.firstAt), lastAt: iso(one.lastAt),
      owner: owner ? { name: owner.name || '', email: owner.email || '', guest: Boolean(owner.isAnonymous), student: owner.student === true, off: owner.isDisabled === true, suspended: owner.disabledBy === 'moderation' } : null,
      teacher: one.teacher ? { says: one.teacher.says, at: iso(one.teacher.at) } : null,
      decision: one.decision ? { action: one.decision.action, reason: one.decision.reason || null, at: iso(one.decision.at) } : null,
      reports: rows.map((row) => ({ id: row._id, reason: row.reason, note: row.note, child: row.child === true, at: iso(row.at), who: whoSent(row, accounts.get(row.userId)), counts: reportCounts(accounts.get(row.userId), row.at, config) })),
    }
  }
  const iso = (value) => (value ? new Date(value).toISOString() : null)
  const whoSent = (row, account) => reporterWords({ guest: row.guest || account?.isAnonymous, gone: !account, student: false, days: account?.createdAt ? Math.floor((new Date(row.at).getTime() - new Date(account.createdAt).getTime()) / DAY) : null })

  // What waits, in the order a person should look at it: open to people while somebody says a child is at risk, closed
  // already, urgent, reported again after a restore, the rest. The oldest first in each.
  const OPEN = { status: 'open', hidden: { $ne: 'checking' } }
  const ORDER = [
    { ...OPEN, child: true },
    { status: 'open', hidden: 'checking' },
    { ...OPEN, child: { $ne: true }, urgent: true },
    { ...OPEN, child: { $ne: true }, urgent: { $ne: true }, again: true },
    { ...OPEN, child: { $ne: true }, urgent: { $ne: true }, again: { $ne: true } },
  ]
  async function firstWaiting(size) {
    const rows = []
    for (const one of ORDER) if (rows.length < size) rows.push(...await cases.find(one, { sort: { firstAt: 1 }, limit: size - rows.length }).toArray())
    return rows
  }

  /** The Reported slates tab: what waits (ORDER) or what was decided. */
  async function list(principal, { tab = 'waiting', limit = 50 } = {}) {
    await requireAdministrator(principal)
    const size = Math.min(Math.max(Number(limit) || 50, 1), 100)
    const waiting = tab !== 'decided'
    const page = waiting ? await firstWaiting(size) : await cases.find({ status: 'closed' }, { sort: { lastAt: -1 }, limit: size }).toArray()
    const all = page.length ? await reports.find({ slateId: { $in: page.map((one) => one._id) } }, { sort: { at: -1 } }).toArray() : []
    const accounts = await withTurnedDown([...page.map((one) => one.ownerId), ...all.map((row) => row.userId)])
    const out = []
    for (const one of page) out.push(await shown(one, { accounts, rows: all.filter((row) => row.slateId === one._id && (waiting ? row.status === 'open' : true)).slice(0, 50) }))
    return { on: on(), cases: out, total: await cases.countDocuments({ status: waiting ? 'open' : 'closed' }) }
  }

  /** Whether the tab shows: reporting is on, or something still waits or is hidden from when it was. */
  async function waiting(principal) {
    await requireAdministrator(principal)
    return { on: on(), waiting: await cases.countDocuments({ status: 'open' }), any: Boolean(await cases.findOne({}, { projection: { _id: 1 } })) }
  }

  /** What an administrator reads to decide: the slate drawn, its photos and files to open, and every word on it, also what the drawing does not show. */
  async function open(principal, { slateId } = {}) {
    await requireAdministrator(principal)
    const one = isId(slateId) ? await cases.findOne({ _id: slateId }) : null
    if (!one) throw problem(404, 'not_found', 'Nobody reported a slate with that id.')
    const slate = (await findSlate(slateId)) || (await trash.kept(slateId))
    if (!slate) return { slateId, gone: true, svg: null, attached: null, words: '' }
    let svg = null
    try { svg = await picture(slate) } catch (error) { log.error?.('[slate-reports] picture', error?.message) }
    return { slateId, gone: false, svg, attached: await attached(slate, (one.aside || []).map((file) => file.from)), words: String(await words(slate) || '').slice(0, 20_000) }
  }

  /**
   * An administrator's decision. restore: nothing is wrong (a hidden slate opens again as it was; a removed one too, until
   * its 30 days end). remove: it leaves every door, the owner is told why. suspend: and the owner's account is turned off,
   * never a student's or an administrator's.
   */
  async function decide(principal, { slateId, action, reason, message, reinstate: turnOn = false } = {}) {
    await requireAdministrator(principal)
    if (!SLATE_DECISIONS.includes(action)) throw problem(400, 'invalid_request', `action is one of ${SLATE_DECISIONS.join(', ')}.`, { field: 'action' })
    const one = isId(slateId) ? await cases.findOne({ _id: slateId }) : null
    if (!one) throw problem(404, 'not_found', 'Nobody reported a slate with that id.')
    const said = typeof message === 'string' && message.trim() ? message.trim().slice(0, REPORT_NOTE_MAX) : null
    if (action === 'restore') return restore(principal, one, turnOn === true)
    if (!Object.hasOwn(OWNER_REASONS, reason)) throw problem(400, 'invalid_request', 'Choose the reason the owner is told.', { field: 'reason' })
    if (action === 'suspend') await maySuspend(principal, one)
    const slate = await findSlate(slateId)
    const gone = !(slate ? await trash.put({ _id: slateId }, { checking: { state: 'removed' } }) : (await trash.remove(slateId)) || (await trash.take(slateId, { state: 'removed' })))
    if (!gone) await quietly('library', () => library.hide({ slateId, shareId: one.shareId, ownerId: one.ownerId }))
    const suspended = action === 'suspend' ? Boolean(await suspend(one.ownerId)) : false
    await close(one, { action, reason, by: principal.userId, suspended, gone }, 'removed', { hidden: gone ? null : 'removed', filesDue: gone ? null : at() })
    if (!gone) await quietly('files', () => doFiles(one))
    await quietly('owner', () => tellOwner({ userId: one.ownerId, slateId, name: one.name, kind: suspended ? 'suspended' : 'removed', reason, message: said }))
    return { slateId, action, suspended, gone }
  }

  // The stored files only a removed slate used: at once, and again later for what could not be done now (sweep). due: the
  // time this is for; one written meanwhile (another decision, the slate gone) stays, and is done next.
  async function doFiles({ _id }) {
    const one = await cases.findOne({ _id }, { projection: { shareId: 1, filesDue: 1 } })
    if (!one?.filesDue) return
    const next = await settleFiles({ slateId: _id, shareId: one.shareId })
    await cases.updateOne({ _id, filesDue: one.filesDue }, { $set: { filesDue: next ? new Date(next) : null } })
  }

  async function maySuspend(principal, one) {
    if (!one.ownerId) throw problem(409, 'no_owner', 'Nobody owns this slate any more.')
    if (one.ownerId === principal.userId || await isAdministrator(one.ownerId)) throw problem(409, 'administrator', 'An administrator’s account is not turned off from here.')
    const owner = (await accountsOf([one.ownerId])).get(one.ownerId)
    if (!owner) throw problem(409, 'no_owner', 'This account was deleted. Remove the slate instead.')
    if (owner.student) throw problem(409, 'student', 'A student’s account is never turned off from here. Remove the slate; their teacher is told.')
  }

  async function restore(principal, one, turnOn) {
    const back = one.hidden ? await trash.release(one._id, principal) : null
    if (one.hidden && !back) throw problem(410, 'gone', 'This slate was deleted for good, so it cannot come back.')
    if (back?.restored) await quietly('library', () => library.show({ slateId: one._id }))
    const slate = back?.restored || !one.hidden ? await findSlate(one._id) : null
    const reinstated = turnOn && one.decision?.action === 'suspend' ? Boolean(await reinstate(one.ownerId)) : false
    await close(one, { action: 'restore', by: principal.userId, ...(reinstated && { reinstated }), ...(back?.gone && { gone: true }) }, 'restored',
      { hidden: null, filesDue: one.hidden === 'removed' ? at() : null, restoredAt: at(), restoredRevision: revisionOf(slate) })
    if (one.hidden === 'removed') await quietly('files', () => doFiles(one))
    // an owner who was never told anything is not told that nothing happened
    if (back?.restored) await quietly('owner', () => tellOwner({ userId: one.ownerId, slateId: one._id, name: one.name, kind: 'restored', wasRemoved: one.hidden === 'removed' }))
    return { slateId: one._id, action: 'restore', restored: Boolean(back?.restored), reinstated, gone: Boolean(back?.gone), trashed: Boolean(back?.trashed) }
  }

  async function close(one, decision, outcome, set = {}) {
    const row = { ...decision, at: at() }
    // (a restored slate's earlier reports were turned down too, when it had been removed)
    await reports.updateMany({ slateId: one._id, $or: [{ status: 'open' }, { outcome: 'removed' }] }, { $set: { status: 'resolved', outcome, resolvedAt: row.at } })
    await cases.updateOne({ _id: one._id }, { $set: { status: 'closed', open: 0, why: null, toldAt: null, tellWaits: false, decision: row, history: [...(one.history || []), row].slice(-20), lastAt: row.at, ...set } })
  }

  /** The reports a teacher answers: slates in the classes they teach, except their own. Never who sent one. */
  async function forTeacher(principal) {
    if (!on() || !principal?.userId) return { cases: [] }
    const rows = await cases.find({ status: 'open', teacherIds: principal.userId }, { sort: { lastAt: -1 }, limit: 100 }).toArray()
    const mine = []
    for (const one of rows) if (!one.teacher && one.ownerId !== principal.userId && await teaches(principal.userId, one.classId)) mine.push(one)
    if (!mine.length) return { cases: [] }
    const all = await reports.find({ slateId: { $in: mine.map((one) => one._id) }, status: 'open' }, { sort: { at: -1 } }).toArray()
    const accounts = await accountsOf(mine.map((one) => one.ownerId))
    return {
      cases: mine.map((one) => ({
        slateId: one._id, shareId: one.shareId, name: one.name, className: one.className || '', author: accounts.get(one.ownerId)?.name || '',
        hidden: Boolean(one.hidden), child: one.child === true, urgent: one.urgent === true,
        reports: all.filter((row) => row.slateId === one._id).slice(0, 20).map((row) => ({ id: row._id, reason: row.reason, note: row.note, at: iso(row.at) })),
      })),
    }
  }

  /** A teacher's answer: 'fine' (nothing wrong) or 'trash' (into the trash, as their Delete). An urgent report stays with the administrators too. */
  async function teacherDecide(principal, { slateId, action } = {}) {
    requireOn()
    if (!['fine', 'trash'].includes(action)) throw problem(400, 'invalid_request', 'action is fine or trash.', { field: 'action' })
    const one = principal?.userId && isId(slateId) ? await cases.findOne({ _id: slateId, status: 'open', teacherIds: principal.userId }) : null
    if (!one || one.ownerId === principal.userId || !(await teaches(principal.userId, one.classId))) throw problem(404, 'not_found', 'No report of a slate in your classes has that id.')
    if (one.hidden) throw problem(409, 'administrator', 'This slate is closed while an administrator looks at it. They decide.')
    if (action === 'trash') {
      const slate = await findSlate(slateId)
      if (slate) await trashSlate(slate, principal.userId)
    }
    // (only an administrator's Restore keeps a slate from being closed by later reports: a teacher answers for the class, not for a child at risk)
    if (one.urgent) await cases.updateOne({ _id: slateId }, { $set: { teacher: { says: action, by: principal.userId, at: at() } } })
    else await close(one, { action: action === 'fine' ? 'restore' : 'trash', by: principal.userId, teacher: true }, action === 'fine' ? 'restored' : 'trashed')
    return { slateId, action, waits: one.urgent === true }
  }

  /** What the address of a checked slate says: to its owner, to whoever could open it, and to anyone else nothing. */
  async function closed(principal, input = {}) {
    const found = await openChecked(principal, input)
    if (!found?.row?.checking) return null
    const { row, opens } = found
    const removed = row.checking.state === 'removed'
    if (principal?.userId && row.userId === principal.userId) {
      if (!removed) return { state: 'checking', yours: true, name: row.name, title: CHECKING.title, text: CHECKING.owner }
      const why = OWNER_REASONS[(await cases.findOne({ _id: row._id }, { projection: { decision: 1 } }))?.decision?.reason]
      return { state: 'removed', yours: true, name: row.name, title: CHECKING.removedTitle, text: [CHECKING.removedOwner, why, await canReply(row.userId) && CHECKING.removedReply].filter(Boolean).join(' ') }
    }
    // removed: gone, as any slate that is not there
    return opens && !removed ? { state: 'checking', yours: false, title: CHECKING.title, text: CHECKING.visitor } : null
  }

  /** Once a day: how many slates wait for a decision, for the mail (none: null). Urgent ones were told at once. */
  async function digest() {
    if (!on()) return null
    const total = await cases.countDocuments({ status: 'open' })
    if (!total) return null
    const late = await cases.countDocuments({ status: 'open', firstAt: { $lt: new Date(now() - DAY) } })
    return { total, late }
  }

  /**
   * What is kept ends: reports and decisions keepMonths after the decision. A case whose slate is gone for good with
   * nothing decided (its owner deleted it, or their account) is closed, so its reports end too. Runs also when reporting is off.
   */
  async function sweep({ limit = 200 } = {}) {
    const before = new Date(now())
    before.setUTCMonth(before.getUTCMonth() - config.keepMonths)
    const open = await cases.find({ status: 'open' }, { sort: { firstAt: 1 }, limit }).toArray()
    let ended = 0
    for (const one of open) {
      if (await findSlate(one._id) || await trash.kept(one._id)) continue
      await close(one, { action: 'gone', by: null }, 'gone', { hidden: null })
      ended += 1
    }
    for (const one of await cases.find({ filesDue: { $lte: at() } }, { sort: { filesDue: 1 }, limit }).toArray()) await quietly('files', () => doFiles(one))
    await change('closes', ({ rows = [] }) => (rows.some((one) => one.at <= now() - DAY) ? { rows: rows.filter((one) => one.at > now() - DAY) } : null))
    const gone = await reports.deleteMany({ status: 'resolved', resolvedAt: { $lt: before } })
    const decided = await cases.deleteMany({ status: 'closed', lastAt: { $lt: before }, 'aside.0': { $exists: false } })
    return { ended, reports: gone?.deletedCount || 0, cases: decided?.deletedCount || 0 }
  }

  /**
   * Slates were deleted for good, by any door (removal-hooks.mjs slatesRemoved): what was decided stays its months, the
   * slate's name and address do not, nor the id of an owner whose account is gone too. → how many cases
   */
  async function slatesGone(ids) {
    const list = Array.isArray(ids) ? ids.filter(isId) : []
    const rows = list.length ? await cases.find({ _id: { $in: list } }, { projection: { _id: 1, ownerId: 1, aside: 1 } }).toArray() : []
    if (!rows.length) return 0
    const accounts = await accountsOf(rows.map((one) => one.ownerId))
    for (const one of rows) await cases.updateOne({ _id: one._id }, { $set: { name: GONE_NAME, shareId: null, ...(one.aside?.length && { filesDue: at() }), ...(one.ownerId && !accounts.has(one.ownerId) && { ownerId: null }) } })
    return rows.length
  }

  /**
   * An account is deleted: its reports stay with the slate they are about, with nothing that says whose they were. Of the
   * slates it made that were reported, and the classes it taught, its id goes as well. A slate that still waits for a
   * decision (trash keepChecked) keeps its owner's id until it goes for good (slatesGone): an administrator decides on it.
   */
  async function forget(userId) {
    if (!isId(userId)) return
    await reports.updateMany({ userId }, { $set: { userId: null, addressHash: null, networkHash: null } })
    await reports.updateMany({ ownerId: userId }, { $set: { ownerId: null } })
    await change('closes', ({ rows = [] }) => (rows.some((one) => one.userId === userId || one.ownerId === userId) ? { rows: rows.filter((one) => one.userId !== userId && one.ownerId !== userId) } : null))
    const unsigned = (said) => (said?.by === userId ? { ...said, by: null } : said)
    for (const one of await cases.find({ $or: [{ ownerId: userId }, { teacherIds: userId }] }).toArray()) {
      const set = {
        teacherIds: (one.teacherIds || []).filter((id) => id !== userId),
        ...(one.teacher && { teacher: unsigned(one.teacher) }),
        ...(one.decision && { decision: unsigned(one.decision), history: (one.history || []).map(unsigned) }),
      }
      // (whose it is now: a team's slate went to somebody else when they left)
      if (one.ownerId === userId) set.ownerId = ((await findSlate(one._id)) || (await trash.kept(one._id)))?.userId || null
      await cases.updateOne({ _id: one._id }, { $set: set })
    }
    await blocks.forget(userId)
  }

  /** A guest saved their work into an account: their reports and blocks follow. */
  async function move(fromId, toId) {
    if (!isId(fromId) || !isId(toId)) return 0
    await reports.updateMany({ userId: fromId }, { $set: { userId: toId } })
    await reports.updateMany({ ownerId: fromId }, { $set: { ownerId: toId } })
    await cases.updateMany({ ownerId: fromId }, { $set: { ownerId: toId } })
    return blocks.move(fromId, toId)
  }

  return { may, report, queue, list, waiting, open, decide, forTeacher, teacherDecide, closed, digest, flushAlerts, sweep, slatesGone, forget, move }
}
