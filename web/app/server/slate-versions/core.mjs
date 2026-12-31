// A slate's automatic versions (the Versions panel's "Recent" tab), without Meteor
// (server/slate-versions/meteor.js wires the real stores; the tests use stand-ins). The canvas sends
// one after an undo or a redo, kept when it differs enough from the last (slates.createSnapshot); the slate's owner, and a manager or
// the owner of its project, list them, open one and put one back. An agent reads and restores
// exactly what its person may: their own versions of a slate they manage, never another's.
//
// A version is the whole slate as it was. Putting one back keeps the open slate's own id, share
// id, team, owner, sharing and visibility, saves through the
// save core (one revision, one activity entry, every open canvas shows it). On a slate with a board it brings back what lies beside the
// board, and touches nothing on it. The server keeps versions too: while people work (auto.mjs, unless that is turned off) and before a
// save took the notes away (emptied.mjs). One of the latter put back, on any slate, brings back the notes that went and touches nothing else.
//
// Whoever puts one back, the slate as it was right before is kept first, as a version of theirs (`kept: 'before'`): no
// restore without it, and before.mjs says how many stay. Someone who may only edit the slate (a signed-off version is theirs to put back) has just those.
//
// Words that went under a save whose page did not know them are kept for whoever wrote them (`kept: 'words'`, keepFor): the words,
// and the slate as it was. For a member of the slate's team who may still edit it as they look (words-for.mjs), in the panel only.
import { randomUUID } from 'node:crypto'
import { leftOutOf } from '../../imports/api/common/left-out.mjs'
import { hasWorkshop } from '../../imports/api/common/workshop-notes.mjs'
import { besidePutBack, cardIds, notesPutBack, withAnswersOf, withQuestionsOf } from '../../imports/api/common/notes-back.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { MAKERS_WORDS, slateForReader } from '../../imports/api/common/makers-words.mjs'
import { protectedOptions } from '../../imports/api/common/protected-options.mjs'
import { canonicalSecurity } from '../../imports/api/common/security/model.mjs'
import { NOTES_BACK_PLAN, RESTORE_PLAN, whatRestored } from '../../imports/api/common/restored-notes.mjs'
import { restoreOf } from '../../imports/api/common/slate-save-patch.mjs'
import { runKept } from '../../imports/api/common/slate-operation-runs.mjs'
import { restoredMarker } from '../common/older-page-saves.mjs'
import { sharedSaveConditions, validOptionKey } from '../methods/native-slate-save.mjs'
import { wroteWords } from '../slate-save-core.mjs'
import { printOf } from '../../imports/api/common/word-times.mjs'
import { SEARCH_FIELDS } from '../slate-search-fields.mjs'
import { cardsThen, EMPTIED, notesIn, versionsSeenBy } from './emptied.mjs'
import { hasNotes } from './keep.mjs'
import { withoutAnswers } from './erased.mjs'
import { looksAfter } from './looks-after.mjs'

/** `kept` on the version of the slate as it was right before a restore. */
export const BEFORE = 'before'
/** ... and on the one of the slate as it was right before a save went over words of theirs, with those `words`: [{ id, text, at }]. */
export const WORDS = 'words'
/**
 * The versions whoever looks after a slate has of it: theirs, but for those with `words` (their own list), and those kept before
 * its notes went and while people work (`told`: whether they may know of these).
 */
export const versionsOf = (userId, slate, told) => ({ kept: { $ne: WORDS }, ...versionsSeenBy(userId, slate, told) })

/** How many of a list come at once; `whole`: with their text (the panel's, slates.getSnapshots). */
export const VERSION_LIMITS = Object.freeze({ page: 50, whole: 10 })
export const VERSION_WORDS = Object.freeze({
  notFound: 'Slate not found or unavailable.',
  versionNotFound: 'That version was not found.',
  notManaged: 'Only the slate\'s owner, or a manager of its project, can see and restore its versions.',
  workshop: 'This slate has a board, and no earlier version of its notes is kept, so there is nothing to put back.',
  broken: 'That version could not be read, so it cannot be restored.',
  noNotes: 'This version has no notes in it, and the slate has some, so it was not restored. Choose a version with notes. To empty the slate, delete its notes.',
  notKept: 'The slate as it is now could not be kept, so nothing was restored. Try again.',
})

const KEPT_MOST = 20
// Two who type over each other for a while: one version, with all the words that went (ms).
const BURST_MS = 120_000
const WORDS_MOST = 50
const LOOKS_MOST = 500 // saves of the log looked through for whether they have been here since
// What someone else saved this shortly before a restore, its person may not have seen on their page yet (ms).
const JUST_BEFORE = 10_000

const fail = (status, code, message) => Object.assign(new Error(message), { status, code })
const iso = (value) => (value instanceof Date ? value : new Date(value ?? 0)).toISOString()

function parseVersion(row) {
  try {
    const slate = typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : null
    return slate && typeof slate === 'object' && Array.isArray(slate.nodes) ? slate : null
  } catch {
    return null
  }
}

// The slate as a version holds it: what everyone who may edit it is sent (slateForReader), without who sees it, its search
// words and the room's marker. Its security properties are in it where the restore replaces them too.
function beforeText(slate, withSecurity) {
  const { options } = slateForReader(slate, { canEdit: true })
  const kept = Object.entries(options ?? {}).filter(([key]) => key === 'id' || (!protectedOptions.has(key) && !SEARCH_FIELDS.includes(key) && key !== 'collabBaseline'))
  return withoutAnswers(JSON.stringify({ options: Object.fromEntries(kept), shareId: slate.shareId, nodes: slate.nodes ?? [], ...(withSecurity && { security: securityOf(slate.security) }) }))
}
const securityOf = (kept) => {
  const { changed: _changed, ...security } = canonicalSecurity(kept && typeof kept === 'object' ? kept : {})
  return security
}

/**
 * deps: {
 *   snapshots: { find(query, { skip, limit }) → rows newest first, without their text ({ created, notes }), count(query), findOne(query),
 *     keep(row): written, or written anew under its _id; drop(_id); trim(slate): too many of those kept before a restore go (before.mjs),
 *     words(query, limit): rows newest first without their snapshot; setWords(row, words) → whether the row still had the words it was read with, and has these now }
 *   mayHaveWords(userId, slate) → whether words that went are kept for this person there (words-for.mjs)
 *   projectRoleOf(slate, principal) → the caller's role in the slate's project (an agent's is its person's), or null
 *   saveCore: the slate save core
 *   emptiedFor(userId, slate) → whether this person is told of versions kept before the notes went (emptied-for.mjs)
 *   readable(rows) → the rows without what people erased since (erased.mjs)
 *   boardChanges: who changed what on the slate's boards (server/board-changes/core.mjs createBoardChanges), or null
 *   now: the clock (a restore is later than every undo before it)
 *   runs: { insertOne(row) }  what open pages are told of (slateOperationRuns)
 *   replaced: server/replaced-values.mjs, or null
 *   savedBy(slateId, revisions) → who made those saves of the slate: [{ revision, actor }] (slateEvents)
 *   changers(slateId, { rev, at, notesOnly }) → who changed the slate after that save (`rev`; without one: after that time), each once, the latest first: [actor]
 *     (slateEvents; notesOnly: only what was done to notes)
 *   saves(slateId, { before, since }) → the saves of the slate below that revision since then (ms; slateEvents: actor, notes, fields)
 * }
 */
export function createSlateVersions({ snapshots, projectRoleOf, saveCore, now = Date.now, runs = null, replaced = null, saves = async () => [], changers = async () => [], savedBy = async () => [], mayHaveWords = async () => false, boardChanges = null, readable = async (rows) => rows, emptiedFor = async () => true, onError = () => {} }) {
  // The rule slates.createSnapshot uses, too: the slate's owner, or a manager or owner of its project.
  const manages = (slate, principal) => looksAfter(slate, principal?.userId, () => projectRoleOf(slate, principal))
  /** Whether they may know what somebody else deleted from the slate: who sees the versions the server kept before notes went, and puts them back. */
  const seesDeleted = async (principal, slate) => await manages(slate, principal) && Boolean(await emptiedFor(principal.userId, slate))
  // → which of their versions the person has here: a query, as the Versions panel lists them (slates.getSnapshots).
  // canEdit: whether they may edit the slate now.
  async function checked(principal, slate, canEdit = false) {
    if (!slate) throw fail(404, 'not_found', VERSION_WORDS.notFound)
    const all = await manages(slate, principal)
    if (!all && !(canEdit === true && principal?.userId)) throw fail(403, 'forbidden', VERSION_WORDS.notManaged)
    const board = hasWorkshop(slate)
    const theirs = all ? versionsOf(principal.userId, slate, await emptiedFor(principal.userId, slate)) : { slateId: slate._id, userId: principal.userId, kept: BEFORE }
    if (board && !(all && await snapshots.count(theirs))) throw fail(409, 'workshop_slate', VERSION_WORDS.workshop)
    return theirs
  }
  // Whether this person is shown the words of theirs that went on this slate.
  const hasWords = async (principal, slate, canEdit) => Boolean(canEdit === true && principal?.userId && principal.kind !== 'agent' && !hasWorkshop(slate) && await mayHaveWords(principal.userId, slate))
  async function find(theirs, versionId, words = async () => false) {
    const row = await snapshots.findOne({ _id: versionId, ...theirs }) ?? (await words() ? await snapshots.findOne({ _id: versionId, ...theirs, kept: WORDS }) : null)
    if (!row) throw fail(404, 'version_not_found', VERSION_WORDS.versionNotFound)
    return (await readable([row]))[0]
  }

  const history = ({ count, since, changes }) => ({ changeCount: count, changesSince: since, changes })
  // A slate with boards answers who changed what on them, too (`changes`, newest first, by the same skip and limit), to
  // whoever sees names there (canEdit: whether they may edit the slate); its versions only to who may put them back.
  async function list(principal, slate, { skip = 0, limit = 20, canEdit = false } = {}) {
    const changed = slate && hasWorkshop(slate) ? await boardChanges?.list(slate, principal, { skip, limit, canEdit }) : null
    if (changed && !(await manages(slate, principal) && await snapshots.count(versionsOf(principal.userId, slate, await emptiedFor(principal.userId, slate)))))
      return { shareId: slate.shareId, count: 0, versions: [], ...history(changed) }
    // (an agent's rights are its person's, but their own copies from before a restore are for them alone)
    const query = await checked(principal, slate, canEdit === true && principal?.kind !== 'agent')
    const take = Math.min(Math.max(1, limit), VERSION_LIMITS.page)
    const [count, rows] = await Promise.all([snapshots.count(query), snapshots.find(query, { skip: Math.max(0, skip), limit: take })])
    const versions = []
    for (const row of rows) {
      // (one that doesn't say how many notes it holds is read by itself, so a list never holds many versions at once)
      const notes = row.notes ?? parseVersion(row.snapshot ? row : await snapshots.findOne({ _id: row._id }) ?? {})?.nodes.length ?? 0 // eslint-disable-line no-await-in-loop
      versions.push({ versionId: row._id, created: iso(row.created), notes })
    }
    return { shareId: slate.shareId, count, versions, ...(changed && history(changed)) }
  }

  async function get(principal, slate, { versionId }) {
    const row = await find(await checked(principal, slate), versionId)
    const version = parseVersion(row)
    if (!version) throw fail(422, 'version_unreadable', VERSION_WORDS.broken)
    return { shareId: slate.shareId, versionId: row._id, created: iso(row.created), slate: { options: version.options ?? {}, nodes: version.nodes } }
  }

  // Words somebody had saved in these notes (`ids`) go, by a save whose page never knew them (native-slate-save.mjs): they are kept
  // for each person who wrote the last of them, with the slate as it was just before. It stops no save. (two who go on typing over each
  // other all day: the first KEPT_MOST of an hour) → the ids of the notes whose words are kept now.
  // `restore`: the number of the version that replaced them (restoreOf), said with the words.
  async function keepFor(slate, ids, saver, restore = null) {
    const done = []
    try {
      if (hasWorkshop(slate)) return done
      // (the first that may have: one that can't say names nobody, never the writer before)
      const last = (id) => { const touch = (slate.recentTouches ?? []).findLast((one) => wroteWords(one, id) !== false); return touch && wroteWords(touch, id) ? touch.revision : undefined }
      const by = new Map(ids.map((id) => [id, last(id)]))
      const revisions = [...new Set(by.values())].filter(Number.isSafeInteger)
      const writers = new Map((revisions.length ? await savedBy(slate._id, revisions) : []).filter(({ actor }) => actor?.userId && actor.kind === 'person' && !actor.passedOn).map(({ revision, actor }) => [revision, actor.userId]))
      for (const userId of new Set(writers.values())) {
        const words = (slate.nodes ?? []).filter(({ options }) => userId === writers.get(by.get(options?.id)) && String(options.text ?? '').trim()).map(({ options: { id, text } }) => ({ id, text, at: now(), rev: slate.revision ?? 0, ...(restore && { restore }) }))
        // eslint-disable-next-line no-await-in-loop
        if (userId !== saver && words.length && await mayHaveWords(userId, slate) && await keepWords(slate, userId, words)) done.push(...words.map(({ id }) => id))
      }
    } catch (error) { onError(error, slate?._id) }
    return done
  }
  async function keepWords(slate, userId, words) {
    const theirs = (since) => ({ slateId: slate._id, userId, kept: WORDS, created: { $gte: new Date(now() - since) } })
    // (what the new text of a note holds already goes, so that one note typed on letter by letter does not push another's words out)
    for (let tries = 0; tries < 4; tries += 1) {
      const [burst] = await snapshots.words(theirs(BURST_MS), 1) // eslint-disable-line no-await-in-loop
      if (!burst) break
      if (await snapshots.setWords(burst, lasting([...burst.words ?? [], ...words]).slice(-WORDS_MOST))) return true // eslint-disable-line no-await-in-loop
      if (tries === 3) return false
    }
    if (await snapshots.count(theirs(3_600_000)) >= KEPT_MOST) return false
    await snapshots.keep({ _id: randomUUID(), slateId: slate._id, userId, kept: WORDS, words, snapshot: beforeText(slate, false), created: new Date(now()) })
    return true
  }
  // Of one note those that say more than what came after them.
  const lasting = (words) => words.filter(({ id, text }, i) => !words.slice(i + 1).some((later) => later.id === id && later.text.includes(text)))
  // The words of this person's that went here in the last days, newest first, for the panel: [{ _id, created, words: [{ id, text }] }].
  // Of one note those that say more than what came after them (typed on, letter by letter, they are one).
  async function wordsOf(principal, slate, canEdit) {
    if (!slate || !principal?.userId || canEdit !== true) return []
    const rows = await snapshots.words({ slateId: slate._id, userId: principal.userId, kept: WORDS }, KEPT_MOST)
    if (!rows.length || !(await hasWords(principal, slate, canEdit))) return []
    return rows.map(({ _id, created, words = [] }) => ({ _id, created, words: lasting(words).map(({ id, text }) => ({ id, text })).reverse() }))
  }
  // The words of this person's that went under somebody else's save, for a page of theirs that may not have heard of it: { id, text } of
  // each note still there, the last of it, unless it says them again, they answered (wordsSaid) or they wrote in it since, whoever wrote
  // after them. (What a version put back replaced is said with the version: keptSince.)
  async function wordsGone(principal, slate) {
    if (!slate || !principal?.userId) return []
    const rows = await snapshots.words({ slateId: slate._id, userId: principal.userId, kept: WORDS }, KEPT_MOST)
    if (!rows.length || !(await hasWords(principal, slate, true))) return []
    const last = new Map(rows.toReversed().flatMap(({ words = [] }) => words.map((one) => [one.id, one])))
    const says = new Map((slate.nodes ?? []).map(({ options }) => [options?.id, String(options?.text ?? '')]))
    const by = saveCore.nameOwner?.(slate._id, principal)
    const touches = slate.recentTouches ?? []
    const wroteIt = ({ id, rev = 0 }) => Boolean(by) && touches.some((touch) => touch.revision > rev && touch.savesBy === by && wroteWords(touch, id) === true && !touch.words?.some((one) => one.id === id && one.second))
    const asks = [...last.values()].filter((one) => !one.restore && !one.said && says.has(one.id) && !says.get(one.id).includes(one.text) && !wroteIt(one))
    // (longer ago than the slate remembers: where they saved anything of theirs after it, a page of theirs was open and has asked)
    const old = asks.filter(({ rev = 0 }) => touches.filter((touch) => touch.revision > rev).length < (slate.revision ?? 0) - rev)
    const from = Math.min(...old.map(({ rev = 0 }) => rev))
    const later = old.length ? await savedBy(slate._id, Array.from({ length: Math.min(LOOKS_MOST, slate.revision - from) }, (_, i) => from + 1 + i)) : []
    const savedSince = (rev = 0) => later.some(({ revision, actor }) => revision > rev && actor?.userId === principal.userId && actor.kind === 'person' && !actor.passedOn)
    return asks.filter((one) => !old.includes(one) || !savedSince(one.rev)).map(({ id, text }) => ({ id, text }))
  }
  // They have answered about these words of theirs ([[note id, printOf(them)]]): no page or browser asks once more.
  async function wordsSaid(principal, slate, said) {
    if (!slate || !principal?.userId || !Array.isArray(said)) return
    const answered = new Set(said.slice(0, WORDS_MOST).map((one) => JSON.stringify(one)))
    const now = (one) => !one.said && answered.has(JSON.stringify([one.id, printOf(one.text)]))
    for (let tries = 0; tries < 4; tries += 1) {
      const rows = (await snapshots.words({ slateId: slate._id, userId: principal.userId, kept: WORDS }, KEPT_MOST)).filter(({ words = [] }) => words.some(now)) // eslint-disable-line no-await-in-loop
      if (!rows.length) return
      for (const row of rows) await snapshots.setWords(row, row.words.map((one) => (now(one) ? { ...one, said: true } : one))) // eslint-disable-line no-await-in-loop
    }
  }
  // Whether words of this person's that a version put back since restore `since` replaced are there for them to see now.
  async function keptSince(principal, slate, since) {
    if (!slate || !principal?.userId) return false
    const rows = await snapshots.words({ slateId: slate._id, userId: principal.userId, kept: WORDS }, KEPT_MOST)
    return rows.some(({ words = [] }) => lasting(words).some(({ restore }) => restore > since)) && await hasWords(principal, slate, true)
  }
  // One of these with the slate as it was.
  const withWords = async (principal, slate, versionId, canEdit) => {
    const row = slate && await hasWords(principal, slate, canEdit) ? await snapshots.findOne({ _id: versionId, slateId: slate._id, userId: principal.userId, kept: WORDS }) : null
    return row && (await readable([row]))[0]
  }

  // Who has changed the slate since one of these versions, for whoever is about to put it back: { you, others, names }. Names only
  // for whoever is told who changed what on this slate anyway (board-changes/core.mjs reads), null for anyone else.
  async function changedSince(principal, slate, versionId, canEdit) {
    const row = await find(await checked(principal, slate, canEdit), versionId)
    const actors = await changers(slate._id, { rev: Number.isInteger(row.rev) ? row.rev : null, at: new Date(row.created).getTime(), notesOnly: hasWorkshop(slate) })
    // (what a page of theirs only passed on is not surely theirs)
    const others = actors.filter((actor) => actor.userId !== principal.userId || actor.kind === 'agent' || actor.passedOn === true)
    return { you: others.length < actors.length, ...(others.length ? await boardChanges?.called(slate, principal, others) ?? { others: others.length, names: null } : { others: 0, names: null }) }
  }

  // Whether the version took away what somebody else had saved just before: whoever put it back is told so. Only that it did.
  async function othersJustBefore(principal, slate, revision, { notes, removed, settings }) {
    const changed = new Set([...notes, ...removed])
    // (the view port holds the size of the window the slate was last saved from: no change of anybody's)
    const options = new Set(settings.filter((key) => key !== 'viewPort').map((key) => 'options.' + key))
    const rows = await saves(slate._id, { before: revision, since: now() - JUST_BEFORE })
    return rows.some(({ actor, notes: ids = [], fields = [] }) => (actor?.userId !== principal.userId || actor.passedOn === true) && (ids.some((id) => changed.has(id)) || fields.some((field) => options.has(field))))
  }

  // Open pages read the slate again, and a page that saves before it did is told what the version holds instead. What the
  // room still has of these notes is known to be older (replaced).
  async function tell(principal, slate, revision, restored, before, after, { differs, plan, receipt }) {
    await runs?.insertOne(receipt({
      _id: randomUUID(), // (text: a page takes no run with another kind of id)
      userId: principal.userId,
      tokenId: principal.tokenId ?? null,
      slateId: slate._id,
      slateShareId: slate.shareId,
      idempotencyKey: null,
      revision,
      restored: { ...restored, notes: [...new Set([...restored.notes, ...differs])] },
      plan,
      userMessage: '',
      ...replaced?.of(slate._id, before.nodes, after.nodes),
      createdAt: now(),
      ...runKept(now()),
    }))
  }

  // versionId: one of theirs, or `signed`: a signed-off version's slate, read by its own rule (actions/slate-versions.mjs).
  // restoreId: the page's own name for this restore, which counts once. differs: the notes that looked different from the
  // version on the page it was pressed on. A page that put it back itself (`whole`) also loses the settings the version lacks.
  // receipt(run, before, after) → the run as it is stored: an agent's with what its slates.undo takes back.
  async function restore(principal, slate, { versionId = null, signed = null, restoreId = null, differs = [], canEdit = false, whole = false, receipt = (run) => run }) {
    const theirs = await checked(principal, slate, canEdit)
    const row = signed ? null : await find(theirs, versionId, () => hasWords(principal, slate, canEdit))
    const version = signed ?? parseVersion(row)
    if (!version || !Array.isArray(version.nodes)) throw fail(422, 'version_unreadable', VERSION_WORDS.broken)
    // (kept before notes went: those come back, and nothing that stands is touched, the settings neither)
    const notesOnly = row?.kept === EMPTIED
    // (a signed-off version replaces the security properties as well, and so does going back to the slate from before that)
    const security = signed?.security ?? (row?.kept === BEFORE && version.security ? securityOf(version.security) : null)
    // The version's settings, never the slate's identity, sharing or visibility (protectedOptions).
    // The room may still hold an undo and changes from before this moment. The marker (restoredMarker) says so, and a page
    // that opens the slate draws none of them over the version. The slate's real size is the version's, or none.
    const kept = (key) => !validOptionKey(key) || protectedOptions.has(key) || key === 'collabBaseline' || (whole && MAKERS_WORDS.includes(key))
    const options = Object.fromEntries(Object.entries(version.options ?? {}).filter(([key]) => !kept(key)))
    // (the settings of a slate with a board are the board's too, and notes that come back change none)
    const settingsOver = (current) => (notesOnly || hasWorkshop(current) ? {} : {
      ...(current.options?.space3d && { space3d: null }),
      ...(whole && Object.fromEntries(Object.keys(current.options ?? {}).filter((key) => !kept(key) && !SEARCH_FIELDS.includes(key) && current.options[key] !== null).map((key) => [key, null]))),
      ...options,
    })
    const beforeId = randomUUID()
    let wrote = false
    let before = null
    let set = null
    let put = version.nodes
    try {
      const saved = await saveCore.save({
        slateId: slate._id,
        actor: principal,
        source: 'restore',
        conditions: { userId: slate.userId ?? null, ...sharedSaveConditions(slate, principal.userId) },
        // (also long after: its name is looked for in the log too)
        ...(restoreId && { saveId: restoreId, kept: true }),
        build: async (current) => {
          // A slate that became a workshop since it was read is not restored over.
          const board = hasWorkshop(current)
          if (board ? signed || !hasWorkshop(slate) : hasWorkshop(slate) && !notesOnly) throw fail(409, 'workshop_slate', VERSION_WORDS.workshop)
          before = current
          const here = current.nodes ?? []
          // (a page that left right after an undo kept such ones: keep.mjs emptyOver)
          if (!notesOnly && !version.nodes.length && hasNotes(current)) throw fail(409, 'empty_version', VERSION_WORDS.noNotes)
          // (a version of the slate's own holds no answers people sent, a signed-off one not the questions: those there now stay)
          const cards = cardIds(slateBoards(current).map((one) => one.model.workshop))
          if (notesOnly) put = notesPutBack(here, version.nodes, row.gone ?? [], cards)
          else if (board) put = besidePutBack(here, version.nodes, cards, new Set(row.cards))
          else put = (row ? withAnswersOf : withQuestionsOf)(here, version.nodes)
          set = { ...settingsOver(current), collabBaseline: restoredMarker(current, slate._id, now()) }
          // (this is what the save replaces, or it is not made: another one in between, and this is written anew. Notes that come back
          // beside a board replace nothing)
          try {
            wrote = !(board && notesOnly)
            const snapshot = wrote && beforeText(current, Boolean(security))
            if (wrote) await snapshots.keep({ _id: beforeId, slateId: slate._id, userId: principal.userId, kept: BEFORE, snapshot, bytes: Buffer.byteLength(snapshot), notes: notesIn(current), rev: current.revision ?? 0, ...cardsThen(current), created: new Date(now()) })
          } catch (error) {
            onError(error, slate._id)
            throw fail(503, 'version_not_kept', VERSION_WORDS.notKept)
          }
          return { set: {
            nodes: put,
            ...Object.fromEntries(Object.entries(set).map(([key, value]) => ['options.' + key, value])),
            ...(security && !board && { security: { ...security, changed: (current.revision ?? 0) + 1 } }),
          } }
        },
      })
      const answer = { ok: true, shareId: slate.shareId, ...(row && { versionId: row._id }), revision: saved.revision, notes: put.length }
      if (wrote) await snapshots.trim?.(slate).catch((error) => onError(error, slate._id)) // (what is too many now goes with the next)
      if (saved.repeated) return { ...answer, repeated: true, all: restoreOf(saved.slate.options?.collabBaseline) }
      const [was, is] = [{ nodes: before.nodes ?? [], options: { ...before.options, collabBaseline: set.collabBaseline } }, { nodes: put, options: set }]
      const restored = { ...whatRestored({ ...set.collabBaseline, before: was, after: is }), ...(notesOnly && { notesBack: true }) }
      // (what a page has otherwise than the version is no reason to read a note again that only stands beside those that came back)
      const back = new Set(notesOnly ? restored.notes : [])
      const about = notesOnly ? { differs: differs.filter((id) => back.has(id)), plan: NOTES_BACK_PLAN } : { differs, plan: RESTORE_PLAN }
      const after = { ...before, options: { ...before.options, ...set }, nodes: put }
      await tell(principal, slate, saved.revision, restored, was, is, { ...about, receipt: (run) => receipt(run, before, after) }).catch((error) => onError(error, slate._id))
      // (words the version replaced are kept for whoever wrote them, unless it says them too)
      const says = new Map(is.nodes.map(({ options }) => [options?.id, String(options?.text ?? '')]))
      const over = [...restored.notes, ...restored.removed].filter((id) => { const text = String(was.nodes.find(({ options }) => options?.id === id)?.options.text ?? ''); return text.trim() && !says.get(id)?.includes(text) })
      if (over.length) await keepFor(before, over, principal.userId, set.collabBaseline.all)
      // (the version is back, whatever becomes of this)
      const others = !notesOnly && await othersJustBefore(principal, slate, saved.revision, restored).catch(() => false)
      const left = leftOutOf(saved.refused)
      return { ...answer, all: set.collabBaseline.all, ...(wrote && { before: beforeId }), ...(notesOnly && { notesBack: true }), ...(others && { others }), ...(left && { warnings: [left] }) }
    } catch (error) {
      // (only where the save was surely not made: a connection lost as it was written says nothing of that)
      if (wrote && ['save_refused', 'slate_changed', 'workshop_slate', 'version_not_kept'].includes(error?.code)) await snapshots.drop(beforeId).catch((failed) => onError(failed, slate._id))
      if (error?.code === 'save_refused') throw fail(404, 'not_found', VERSION_WORDS.notFound)
      throw error
    }
  }

  return { list, get, keepFor, keptSince, wordsGone, wordsOf, wordsSaid, withWords, changedSince, restore, manages, seesDeleted }
}
