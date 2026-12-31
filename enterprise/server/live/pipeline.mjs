// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The pipeline: what a CallSession hears (segments), built into the slate. Per closed window
// (enterprise/live/window.mjs):
//   1. fold    the window into the ledger (fold.mjs: one call.build request), kept in liveLedger
//   2. desired the mind map the ledger makes (desired.mjs)
//   3. read    the slate, its event log since the revision the agent last saw, who changed which of
//              the agent's notes since (recipes/ownership.mjs touchedSince) and the agent's own notes
//              (liveNotes, as recipeNotes)
//   4. plan    reconcile (recipes/reconcile.mjs, prefix 'lv', instance the session): adds what is
//              new, updates the agent's own notes, never moves a note it placed, never changes or
//              deletes one a person changed, removes only its own
//   5. save    one save per window through slates.applyOperations as the session's live principal
//              (builtin 'slatebox': saved directly, the "Slatebox agent" cursor), with expectedRevision.
//              More than one plan (over 50 operations) saves under the same window run, and its
//              receipt holds every save. On slate_changed: one fresh read and retry, else the window
//              is carried (the next window's save holds it too: the desired state is the whole ledger).
//   6. paused  423 agents_paused: saving stops, folding goes on, the session is marked paused. Once
//              people resume agents the browser offers one catch-up save (catchUp, live.catchUp).
//   7. cursor  each window is its own presence run (runId <session>:w<seq>) with one plan of at most
//              3 steps, well under a run's 3 plans, 40 steps and 30 s of silence.
//   8. receipt liveReceipts: the window, its run, its saves (operation run ids), the revision, a
//              summary and counts; the browser gets saved { receiptId, summary, counts }.
//   9. boards  the call's smart components (enterprise/live/components.mjs): a board is added with
//              add_component (one operation, the slate's revision) once the ledger has something for
//              it and the slate has room (8 boards), then kept in step with workshop_edits (the board's
//              own revision) through reconcileBoard, as the window's principal. A card a person moved,
//              renamed or removed is theirs; the agent never puts a card in the decision log's Final.
//              Each board save keeps the edits that take it back (inverse) in the receipt.
// Steering (instruct, live.instruct): a typed instruction read by steering.mjs into a ledger edit,
// saved as one update of its own (the ledger rows as they were are in its receipt).
// The end (end({ reason })): for a call that ended (recap.mjs RECAP_REASONS), the tidy pass and the
// recap, saved as one final update (kind recap); every later save keeps the recap.
// Undo (undo, live.undo): the newest receipt not undone, every save of it taken back with slates.undo
// (notes) and its inverse board edits (cards), as that window's principal: one window, one undoable
// action. While people paused agents, undo is refused in words that say so. What an undone window
// added is the person's choice from then on: its rows are tombstoned and never added again; an
// instruction's or the tidy pass's ledger edit is put back as it was.
// Undo everything (undoAll, live.undoAll): every receipt of the session, newest first, each as its
// own window's principal, stopping at the first one a person changed something of since (it stays
// as they left it); answers how many it took back. A board itself stays (a board cannot be taken off
// a slate), emptied of the agent's cards.
// Gaps (gap({ note: true }), a server feed's stream that dropped: Zoom's cannot be resumed): a
// "Gap in listening at 2:41 PM" note, kept with the session (sessions.addGap) so every later save
// keeps it, saved as an update of its own.
// A past call (importCall, Zoom's transcript after the meeting): its lines in windows of
// IMPORT_LIMITS.lines, each folded and saved once (no cursor pacing: one presence run a window, as
// ever), then the recap.
// Latency, per window, in liveSessions (numbers only): fold ms, save ms, and end to end (from the
// window's first sentence to its notes saved). Targets: p50 10 s, p95 20 s.
// The ledger, the agent's notes, the receipts and where the session is are in the database, so undo
// and catch up work from any server. Nothing said is stored: windows live only in memory here.
import { createWindow, windowTiming } from '../../live/window.mjs'
import { foldWindow } from '../../live/fold.mjs'
import { isOpen, tombstone } from '../../live/ledger.mjs'
import { CENTER_KEY, desiredFromLedger } from '../../live/desired.mjs'
import { LIVE_BOARDS, planBoards, refuseAgentLanes, specOf } from '../../live/components.mjs'
import { RECAP_REASONS, recapBoard, runRecap, summaryNote, tidyLedger } from '../../live/recap.mjs'
import { steer as readInstruction } from '../../live/steering.mjs'
import { STEER_WORDS, UPDATE_WORDS, gapLine } from '../../common/live/words.mjs'
import { LIMITS } from '../../common/live/protocol.mjs'
import { LIVE_LIMITS } from '../../live/requests.mjs'
import { reconcileBoard, reconcileSlate, connectorId, contentHash, matchNewItems } from '../recipes/reconcile.mjs'
import { takesOwnership, touchedSince } from '../recipes/ownership.mjs'
import { livePrincipal, liveTokenId } from './principal.mjs'

export const LIVE_PREFIX = 'lv'
export const PIPELINE_TIMING = Object.freeze({ tickMs: 500, attempts: 2 })
// One change to what the agent saved for a session at a time, across servers (store.sessions.lease):
// held at most ms (a server that stopped mid-save frees it then), waited for at most waitMs.
export const LEASE_TIMING = Object.freeze({ ms: 90_000, waitMs: 60_000, stepMs: 200 })
class LeaseBusy extends Error {
  constructor() {
    super('another update of this call is being saved')
    this.code = 'busy'
  }
}
const busyAnswer = (extra = {}) => ({ ok: false, receiptId: null, code: 'busy', message: UPDATE_WORDS.busy, ...extra })
// a past call's windows: lines a window, the new notes one may add (a model answer's most rows: no
// pacing to keep, so a window may add all it found), and windows at most (the import's 6000 lines)
export const IMPORT_LIMITS = Object.freeze({ lines: 20, maxNew: LIVE_LIMITS.rowsPerAnswer, windows: 300 })
const NODE = 'node:'

// The meeting's topic: the slate's name, unless nobody named it (or it took a board's name when the
// agent's first board was added to an untitled slate).
const meetingTopic = (name, boards = []) => {
  const text = String(name || '').trim()
  if (!text || /^untitled( slate)?$/i.test(text)) return 'This call'
  return boards.some((b) => b.title && b.title === text) ? 'This call' : text
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`
const andList = (parts) => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0])

/** The words a saved window's receipt carries ("Added 3 notes and updated 1"). */
export function summaryOf(stats) {
  const parts = []
  const adds = []
  if (stats.added) adds.push(plural(stats.added, 'note', 'notes'))
  if (stats.boards) adds.push(plural(stats.boards, 'board', 'boards'))
  if (stats.cards) adds.push(plural(stats.cards, 'card', 'cards'))
  if (adds.length) parts.push(`added ${andList(adds)}`)
  if (stats.updated) parts.push(`updated ${stats.updated}`)
  if (stats.removed) parts.push(`removed ${stats.removed}`)
  if (!parts.length) return 'Updated the slate.'
  const text = parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0]
  return `${text[0].toUpperCase()}${text.slice(1)}.`.slice(0, LIMITS.summary)
}

/** The ids a plan's operations touch (notes and lines), to keep only what a partial save saved. */
function idsOf(plans) {
  const ids = new Set()
  for (const plan of plans) {
    for (const op of plan.operations || []) {
      for (const id of op.ids || []) ids.add(id)
      for (const id of op.target?.ids || []) ids.add(id)
      for (const id of op.connectionIds || []) ids.add(id)
      if (op.kind === 'disconnect_nodes' && op.from?.ids?.[0] && op.to?.ids?.[0]) ids.add(connectorId(op.from.ids[0], op.to.ids[0]))
    }
  }
  return ids
}

/** A ledger key from a reconcile row's key ('node:point:x' → 'point:x'); null for the center and lines. */
const ledgerKeyOf = (row) => (row?.kind === 'note' && String(row.key).startsWith(NODE) && row.key !== NODE + CENTER_KEY ? row.key.slice(NODE.length) : null)

const codeOf = (error) => error?.code || error?.error || null

// A board's lane keys to their ids, from reconcile's lane rows ('lane:final' → the lane's id).
const laneIdsOf = (rows) => new Map(rows.filter((r) => r.kind === 'lane').map((r) => [String(r.key).replace(/^lane:/, ''), r.noteId]))
const cardRef = (edit) => (typeof edit.card === 'object' && edit.card ? edit.card.id : edit.card)

/**
 * The edits that take a board save back, from the board before it (card edits only: a fresh board's
 * lanes stay as the agent named them). add_card's comes once the card's id is known (made); a card taken
 * away comes back with the key it had (owned).
 */
function inverseOf(edits, before, made = [], owned = new Map()) {
  const out = []
  const card = (id) => before.cards.find((c) => c.id === id)
  for (const edit of edits) {
    if (edit.kind === 'rename_card') {
      const was = card(cardRef(edit))
      if (was) out.push({ kind: 'rename_card', card: { id: was.id }, label: was.label })
    } else if (edit.kind === 'move_card') {
      const was = card(cardRef(edit))
      if (was) out.push({ kind: 'move_card', card: { id: was.id }, lane: { id: was.laneId } })
    } else if (edit.kind === 'remove_card') {
      const was = card(cardRef(edit))
      if (was) out.push({ kind: 'add_card', lane: { id: was.laneId }, label: was.label || 'Card', key: edit.key ?? owned.get(was.id)?.key ?? null, was: was.id })
    }
  }
  for (const item of made) if (item.kind === 'card') out.push({ kind: 'remove_card', card: { id: item.id } })
  return out.reverse()
}
// the card ids a board save touched (made, changed or removed)
const cardsOf = (edits, made = []) => [...new Set([...edits.map(cardRef).filter(Boolean), ...made.filter((m) => m.kind === 'card').map((m) => m.id)])]

/**
 * deps: {
 *   slates      slates.mjs createLiveSlates (read, board, events, paused, apply, undo, addBoard, boardEdits)
 *   presence?   { plan(principal, slate, steps), end(runId, outcome) } (server/presence)
 *   ai(session) → fold.mjs's ai for the session: { text, complete, userId }
 *   store       { ledger, notes, receipts, sessions } (store.mjs: pipeline and sessionRecord)
 *   config()    liveConfig now (its window timing)
 *   audit?      audit.mjs liveAudit's (undone)
 *   clock?      { now, setInterval, clearInterval }
 *   log?
 * }
 * → { open({ session, emit }) → sink, undo, undoAll, catchUp, instruct, finish, saveWindow (tests) }
 */
export function createLivePipeline({ slates, presence = null, ai, store, config, audit = null, clock = {}, log = console, lease = LEASE_TIMING }) {
  const now = clock.now || Date.now
  const setTick = clock.setInterval || setInterval
  const clearTick = clock.clearInterval || clearInterval
  const sleep = clock.sleep || ((ms) => new Promise((resolve) => setTimeout(resolve, ms)))
  // the sessions this server runs: their sinks, so an action from any page joins the session's own queue
  const sinks = new Map()

  /**
   * fn with the session's lease held (store.sessions.lease): a window's save, an undo, an
   * instruction, a catch-up or the recap never runs beside another for the same session, on any
   * server. Throws LeaseBusy when it cannot be had within lease.waitMs.
   */
  async function exclusive(sessionId, fn) {
    if (!store.sessions.lease) return fn()
    const holder = `${sessionId}:${now()}:${Math.random().toString(36).slice(2, 10)}`
    const until = now() + lease.waitMs
    while (!(await store.sessions.lease(sessionId, holder, lease.ms))) {
      if (now() >= until) throw new LeaseBusy()
      await sleep(lease.stepMs)
    }
    try {
      return await fn()
    } finally {
      await Promise.resolve(store.sessions.release(sessionId, holder)).catch(() => {})
    }
  }

  /**
   * The boards this save keeps in step (components.mjs), after its notes. → { boardSaves, boardsAdded,
   * cards, stop: null | 'paused' } (a board refused for any other reason waits for the next save)
   */
  async function saveBoards({ session, principal, read, wanted, touched, seq, attempt }) {
    const out = { boardSaves: [], boardsAdded: [], cards: 0, stop: null }
    const onSlate = new Map(read.boards.map((b) => [b.boardId, b]))
    const mine = await store.notes.boards(session.id, session.slateId)
    const ours = new Map()
    for (const [key, row] of mine) if (onSlate.has(row.noteId)) ours.set(key, row.noteId)
    // a board an earlier session on this slate added: the same log, filled on
    for (const board of wanted) {
      if (ours.has(board.key) || !store.notes.findBoard) continue
      const earlier = await store.notes.findBoard(session.slateId, board.key)
      if (earlier && onSlate.has(earlier.noteId)) {
        ours.set(board.key, earlier.noteId)
        await store.notes.saveBoardRow(session.id, session.slateId, board.key, earlier.noteId, new Date(now()))
      }
    }
    const { boards, skipped } = planBoards(wanted, { onSlate: read.boards.length, ours: new Set(ours.keys()) })
    if (skipped.length) log.warn?.(`[live] ${session.id}: no room on the slate for ${skipped.length} board(s)`)
    for (const board of boards) {
      let boardId = ours.get(board.key) ?? null
      try {
        if (!boardId) {
          const fresh = await slates.read(session.slateId)
          if (!fresh) return out
          const spec = specOf(board.key) || LIVE_BOARDS.decisions
          const added = await slates.addBoard(principal, {
            shareId: fresh.shareId, component: spec.component, topic: board.title, expectedRevision: fresh.revision,
            idempotencyKey: `${session.id}:${seq}:${attempt}:board:${board.key}`,
          })
          if (!added.boardId) continue
          boardId = added.boardId
          await store.notes.saveBoardRow(session.id, session.slateId, board.key, boardId, new Date(now()))
          out.boardsAdded.push({ key: board.key, boardId })
        }
        const current = await slates.board(session.slateId, boardId)
        if (!current) continue
        const owned = await store.notes.board(session.id, session.slateId, board.key)
        const result = reconcileBoard({ desired: board, current, owned, touched, instanceId: session.id, slateId: session.slateId, now: new Date(now()) })
        const lanes = laneIdsOf([...owned.values(), ...result.ownedUpdates])
        const { edits, refused } = refuseAgentLanes(board.key, result.edits, lanes)
        if (refused) log.warn?.(`[live] ${session.id}: kept ${refused} card edit(s) out of a people-only lane`)
        const updates = [...result.ownedUpdates]
        if (edits.length) {
          const sent = edits.map(({ key: _key, ...edit }) => edit)
          const saved = await slates.boardEdits(principal, {
            shareId: read.shareId, boardId, edits: sent, expectedRevision: current.revision,
            idempotencyKey: `${session.id}:${seq}:${attempt}:${board.key}:${contentHash(sent).slice(0, 12)}`,
          })
          const after = (await slates.board(session.slateId, boardId)) || current
          const made = matchNewItems(edits, current, after)
          for (const item of made) {
            updates.push({ instanceId: session.id, slateId: session.slateId, noteId: item.id, key: item.key, kind: item.kind, owner: 'recipe', personProps: [], hash: contentHash(item.key), gone: false, pending: false, updated: new Date(now()) })
          }
          const addedCards = made.filter((m) => m.kind === 'card').length
          out.cards += addedCards
          out.boardSaves.push({ key: board.key, boardId, receiptId: saved.receiptId, boardRevision: saved.boardRevision, inverse: inverseOf(edits, current, made, owned), cards: cardsOf(edits, made), addedKeys: made.filter((m) => m.kind === 'card').map((m) => m.key) })
        }
        await store.notes.saveBoard(session.id, session.slateId, board.key, updates, result.ownedRemovals)
      } catch (error) {
        const code = codeOf(error)
        if (code === 'agents_paused') {
          out.stop = 'paused'
          return out
        }
        log.warn?.(`[live] ${session.id}: the ${board.title} board waits for the next update (${String(code || error?.message || 'refused').slice(0, 60)})`)
      }
    }
    return out
  }

  /**
   * The ledger saved to the slate as one update: a window's, an instruction's, a catch-up's or the
   * recap's. session: { id, starterId, slateId }. options: { kind, recap, ledgerBefore }.
   * → { outcome: 'saved' | 'unchanged' | 'paused' | 'carried' | 'gone', receipt?, saveMs }
   */
  async function saveWindow(session, rows, seq, { kind = 'window', recap = null, ledgerBefore = null } = {}) {
    const started = now()
    const tokenId = liveTokenId(session.id)
    for (let attempt = 0; attempt < PIPELINE_TIMING.attempts; attempt += 1) {
      const read = await slates.read(session.slateId)
      if (!read) return { outcome: 'gone', saveMs: now() - started }
      read.boards = read.boards || []
      const place = await store.sessions.place(session.id)
      const since = place.lastRevision ?? read.revision
      const owned = await store.notes.owned(session.id, session.slateId)
      const before = new Map([...owned].map(([id, row]) => [id, { ...row }]))
      const events = place.lastRevision === null ? [] : await slates.events(session.slateId, since)
      const touched = touchedSince(events, session.slateId, since, tokenId)
      const desired = desiredFromLedger(rows, { meetingTopic: meetingTopic(read.name, read.boards) })
      // the recap, once the call ended: its note beside the map and its board, kept by every later save
      const theRecap = recap || (store.receipts.recap ? (await store.receipts.recap(session.id))?.recap : null) || null
      if (theRecap) {
        desired.notes.push(summaryNote(theRecap))
        desired.boards.push(recapBoard(theRecap))
      }
      // the moments the agent could not hear and could not carry on from (a dropped Zoom stream)
      for (const gap of (store.sessions.gaps ? await store.sessions.gaps(session.id) : [])) desired.notes.push({ key: `gap:${gap.at}`, text: gap.text })
      // Every board's room (its lanes and their headers, drawn by the page, not stored as notes) is in the way
      // too: a new note lands on free space, never over a board (PROD 2026-12-05: notes over Action items' To do).
      const result = reconcileSlate({
        desired, current: read.slate, owned, touched, waiting: new Set(), ghosts: read.rooms || [], prefix: LIVE_PREFIX, instanceId: session.id, slateId: session.slateId,
        source: 'the call', now: new Date(now()),
      })
      // a note a person deleted: its row is tombstoned, never added again
      const deleted = result.ownedUpdates
        .filter((row) => row.owner === 'person' && (row.personProps || []).includes('deleted') && before.get(row.noteId)?.owner !== 'person')
        .map(ledgerKeyOf).filter(Boolean)
      if (deleted.length) await store.ledger.save(session.id, tombstone(rows, deleted).upserts)
      // boards with nothing to change make no save: known before anything is sent
      const boardsBusy = await boardsNeedWork(session, read, desired.boards, touched)
      if (!result.plans.length && !boardsBusy) {
        await store.notes.save(session.id, session.slateId, result.ownedUpdates, result.ownedRemovals)
        await store.sessions.setPlace(session.id, { lastRevision: read.revision })
        return { outcome: 'unchanged', saveMs: now() - started }
      }
      const runId = `${session.id}:w${seq}`
      const principal = livePrincipal({ id: session.id, starterId: session.starterId }, runId)
      const slateRef = { _id: session.slateId, shareId: read.shareId }
      if (presence?.plan) {
        const steps = [result.stats.added ? `Adding ${plural(result.stats.added, 'note', 'notes')}` : boardsBusy ? 'Updating boards' : 'Updating notes', 'Connecting ideas', 'Done']
        await Promise.resolve(presence.plan(principal, slateRef, steps)).catch(() => {})
      }
      let revision = read.revision
      const runs = []
      const savedPlans = []
      let stop = null
      try {
        for (const [i, plan] of result.plans.entries()) {
          const saved = await slates.apply(principal, { shareId: read.shareId, plan, expectedRevision: revision, idempotencyKey: `${session.id}:${seq}:${attempt}:${i}` })
          revision = saved.revision
          if (saved.operationRunId) runs.push(saved.operationRunId)
          savedPlans.push(plan)
        }
      } catch (error) {
        const code = codeOf(error)
        if (code === 'agents_paused') stop = 'paused'
        else if (code === 'slate_changed') stop = 'changed'
        else {
          if (presence?.end) await Promise.resolve(presence.end(runId, 'stopped')).catch(() => {})
          throw error
        }
      }
      if (stop && !savedPlans.length) {
        if (presence?.end) await Promise.resolve(presence.end(runId, 'stopped')).catch(() => {})
        if (stop === 'paused') {
          await store.sessions.setPlace(session.id, { agents: 'paused' })
          return { outcome: 'paused', saveMs: now() - started }
        }
        if (attempt + 1 < PIPELINE_TIMING.attempts) continue
        return { outcome: 'carried', saveMs: now() - started }
      }
      // what was saved (all of it, or the plans before a refusal) is the agent's now
      const partial = savedPlans.length < result.plans.length
      const savedIds = partial ? idsOf(savedPlans) : null
      const keepRow = (row) => !partial || savedIds.has(row.noteId) || (before.has(row.noteId) && before.get(row.noteId).owner !== row.owner)
      const updates = result.ownedUpdates.filter(keepRow)
      const removals = partial ? result.ownedRemovals.filter((id) => savedIds.has(id) || !before.has(id)) : result.ownedRemovals
      await store.notes.save(session.id, session.slateId, updates, removals)
      // the boards, after the notes (only once every note plan saved)
      const boardsDone = !stop ? await saveBoards({ session, principal, read, wanted: desired.boards, touched, seq, attempt }) : { boardSaves: [], boardsAdded: [], cards: 0, stop: null }
      if (boardsDone.stop === 'paused') stop = 'paused'
      if (!savedPlans.length && !boardsDone.boardSaves.length && !boardsDone.boardsAdded.length) {
        if (presence?.end) await Promise.resolve(presence.end(runId, stop ? 'stopped' : 'done')).catch(() => {})
        await store.sessions.setPlace(session.id, { lastRevision: revision, ...(stop === 'paused' && { agents: 'paused' }) })
        return { outcome: stop === 'paused' ? 'paused' : 'unchanged', saveMs: now() - started }
      }
      const addedIds = new Set(savedPlans.flatMap((plan) => plan.operations.filter((op) => op.kind === 'add_nodes' || op.kind === 'connect_nodes').flatMap((op) => op.ids || [])))
      const added = updates.filter((row) => addedIds.has(row.noteId) && !before.has(row.noteId)).map((row) => ({ noteId: row.noteId, key: row.key, kind: row.kind }))
      const counts = partial
        ? { added: added.filter((a) => a.kind === 'note').length, updated: 0, removed: 0 }
        : { added: result.stats.added, updated: result.stats.updated, removed: result.stats.removed }
      if (boardsDone.boardsAdded.length) counts.boards = boardsDone.boardsAdded.length
      if (boardsDone.cards) counts.cards = boardsDone.cards
      const removedRows = removals.map((id) => before.get(id)).filter(Boolean)
      const receipt = {
        _id: `${session.id}:${seq}`, sessionId: session.id, slateId: session.slateId, windowSeq: seq, kind, runId, operationRunIds: runs,
        revision, summary: kind === 'recap' ? UPDATE_WORDS.recapSaved : summaryOf(counts), counts, added, removedRows,
        boardSaves: boardsDone.boardSaves, boardsAdded: boardsDone.boardsAdded,
        touchedIds: [...idsOf(savedPlans), ...boardsDone.boardSaves.flatMap((b) => b.cards)],
        ...(ledgerBefore && { ledgerBefore }), ...(kind === 'recap' && recap && { recap }),
        at: new Date(now()),
      }
      await store.receipts.insert(receipt)
      await store.sessions.setPlace(session.id, { lastRevision: revision, ...(stop === 'paused' && { agents: 'paused' }) })
      if (presence?.end) await Promise.resolve(presence.end(runId, 'done')).catch(() => {})
      return { outcome: stop === 'paused' ? 'paused' : stop === 'changed' ? 'carried' : 'saved', receipt, saveMs: now() - started }
    }
    return { outcome: 'carried', saveMs: now() - started }
  }

  // Whether any wanted board would change: a board to add, or edits for one the agent keeps.
  async function boardsNeedWork(session, read, wanted, touched) {
    if (!wanted.length) return false
    const onSlate = new Map(read.boards.map((b) => [b.boardId, b]))
    const mine = await store.notes.boards(session.id, session.slateId)
    const ours = new Map()
    for (const [key, row] of mine) if (onSlate.has(row.noteId)) ours.set(key, row.noteId)
    for (const board of wanted) {
      if (ours.has(board.key) || !store.notes.findBoard) continue
      const earlier = await store.notes.findBoard(session.slateId, board.key)
      if (earlier && onSlate.has(earlier.noteId)) ours.set(board.key, earlier.noteId)
    }
    const { boards } = planBoards(wanted, { onSlate: read.boards.length, ours: new Set(ours.keys()) })
    for (const board of boards) {
      const current = ours.has(board.key) ? onSlate.get(ours.get(board.key)) : null
      if (!current) return true
      const owned = await store.notes.board(session.id, session.slateId, board.key)
      const result = reconcileBoard({ desired: board, current, owned, touched, instanceId: session.id, slateId: session.slateId, now: new Date(now()) })
      const lanes = laneIdsOf([...owned.values(), ...result.ownedUpdates])
      if (refuseAgentLanes(board.key, result.edits, lanes).edits.length) return true
    }
    return false
  }

  async function sessionOf(sessionId, userId) {
    const row = await store.sessions.get(sessionId)
    if (!row || !row.userId || row.userId !== userId) return null
    return { id: sessionId, starterId: row.userId, slateId: row.slateId, shareId: row.shareId ?? null, orgId: row.orgId ?? null }
  }

  // Whether someone other than the agent changed what a receipt saved, since it saved it.
  async function changedSince(session, receipt) {
    const ids = new Set(receipt.touchedIds || [])
    if (!ids.size) return false
    const events = await slates.events(session.slateId, receipt.revision)
    const touched = touchedSince(events, session.slateId, receipt.revision, liveTokenId(session.id))
    for (const [id, props] of touched) if (ids.has(id) && (takesOwnership(props) || props.has('*'))) return true
    return false
  }

  /**
   * One receipt taken back: its board edits (inverse, newest first), then its note saves (slates.undo),
   * as its window's principal. strict: stop before anything when a person changed what it saved since.
   * → { ok, code?, message? }
   */
  async function undoReceipt(session, receipt, { strict = false } = {}) {
    if (strict && (await changedSince(session, receipt))) return { ok: false, code: 'changed' }
    const read = await slates.read(session.slateId)
    const shareId = session.shareId || read?.shareId
    const principal = livePrincipal({ id: session.id, starterId: session.starterId }, receipt.runId)
    const events = await slates.events(session.slateId, receipt.revision)
    const others = touchedSince(events, session.slateId, receipt.revision, liveTokenId(session.id))
    for (const saved of [...(receipt.boardSaves || [])].reverse()) {
      const current = await slates.board(session.slateId, saved.boardId)
      if (!current) continue
      const present = new Set(current.cards.map((c) => c.id))
      // a card someone changed since (or took away) is theirs: its edit is not taken back
      const theirs = (id) => (others.has(id) && takesOwnership(others.get(id))) || (!present.has(id))
      // (a card this undo takes away frees its number: the one that had it before comes back)
      const freed = new Set(saved.inverse.filter((edit) => edit.kind === 'remove_card' && !theirs(cardRef(edit))).map(cardRef))
      const inverse = saved.inverse.filter((edit) => (edit.kind === 'add_card' ? !present.has(edit.was) || freed.has(edit.was) : !theirs(cardRef(edit))))
      if (strict && inverse.length < saved.inverse.length) return { ok: false, code: 'changed' }
      if (!inverse.length) continue
      const sent = inverse.map(({ key: _k, was: _w, ...edit }) => edit)
      try {
        await slates.boardEdits(principal, { shareId, boardId: saved.boardId, edits: sent, expectedRevision: current.revision, message: 'Took back the agent\'s update from the call', idempotencyKey: `${receipt._id}:undo:${saved.boardId}:${contentHash(sent).slice(0, 12)}` })
      } catch (error) {
        const code = codeOf(error)
        if (code === 'agents_paused') return { ok: false, code: 'agents_paused', message: UPDATE_WORDS.undoPaused }
        if (strict) return { ok: false, code: 'changed' }
        log.warn?.(`[live] ${session.id}: a board edit could not be taken back (${String(code || 'refused').slice(0, 60)})`)
        continue
      }
      // the cards it added are the person's choice now (never added again); the ones it removed are back, the agent's again
      const owned = await store.notes.board(session.id, session.slateId, saved.key)
      const after = (await slates.board(session.slateId, saved.boardId)) || current
      const updates = []
      for (const row of owned.values()) {
        if (row.kind === 'card' && saved.cards.includes(row.noteId) && inverse.some((e) => e.kind === 'remove_card' && cardRef(e) === row.noteId)) {
          updates.push({ ...row, owner: 'person', personProps: [...new Set([...(row.personProps || []), 'undone'])], updated: new Date(now()) })
        }
      }
      const adds = inverse.filter((e) => e.kind === 'add_card')
      const left = [...adds]
      const back = []
      for (const item of matchNewItems(inverse, current, after)) {
        if (item.kind !== 'card') continue
        const label = after.cards.find((c) => c.id === item.id)?.label
        const at = left.findIndex((e) => (e.key ?? null) === (item.key ?? null) && e.label === label)
        if (at >= 0) back.push({ ...item, was: left.splice(at, 1)[0].was })
      }
      const again = new Set(back.map((item) => item.id))
      // an undone card whose number the old one has again is remembered by its key
      for (const [n, row] of updates.entries()) if (again.has(row.noteId)) updates[n] = { ...row, noteId: `gone:${row.key}` }
      for (const item of back) {
        const row = owned.get(item.was)
        if (item.key) updates.push({ instanceId: session.id, slateId: session.slateId, noteId: item.id, key: item.key, kind: 'card', owner: 'recipe', personProps: [], hash: contentHash(item.key), gone: false, pending: false, updated: new Date(now()) })
        else if (row && !freed.has(item.was)) updates.push({ ...row, noteId: item.id, owner: 'recipe', personProps: [], updated: new Date(now()) })
      }
      const gone = back.map((item) => item.was).filter(Boolean)
      await store.notes.saveBoard(session.id, session.slateId, saved.key, updates, gone)
    }
    const ids = [...(receipt.operationRunIds || [])].reverse()
    // one ask for each save, and one more for each edit somebody took back already by other means: undo names that one,
    // changes nothing, and reaches the edit before it when it is asked again
    for (let k = 0, asks = 0; k < ids.length && asks < ids.length + 20; asks += 1) {
      const runId = ids[k]
      try {
        const body = await slates.undo(principal, shareId)
        k += 1
        // the save core takes back the agent's newest run: one that is not this receipt's is never marked as it
        if (body?.undone && body.undone !== runId) {
          log.error?.(`[live] ${session.id}: undo took back ${body.undone}, not ${runId}`)
          return { ok: false, code: 'mismatch', message: UPDATE_WORDS.undoMismatch }
        }
      } catch (error) {
        const code = codeOf(error)
        if (code === 'agents_paused') return { ok: false, code: 'agents_paused', message: UPDATE_WORDS.undoPaused }
        // its receipt could not hold what it changed (slate-undo-record.mjs receiptWith): it stays, whoever asks
        if (code === 'edit_too_large') return { ok: false, code, message: UPDATE_WORDS.undoTooLarge }
        if (code === 'nothing_to_undo' && error?.details?.edit) {
          if (error.details.edit === runId) k += 1
          continue
        }
        if (code === 'nothing_to_undo') break
        throw error
      }
    }
    await store.receipts.undone(receipt._id, now())
    // what the window added is the person's call from now on: its rows never come back; the center
    // (and its lines) come back with the next note, so the map keeps its middle
    const rows = await store.ledger.rows(session.id)
    const keys = (receipt.added || []).map(ledgerKeyOf).filter(Boolean)
    if (keys.length) await store.ledger.save(session.id, tombstone(rows, keys).upserts)
    // an instruction's or the tidy pass's ledger edit is put back as it was
    if (receipt.ledgerBefore?.length) await store.ledger.restore(session.id, receipt.ledgerBefore)
    const centerId = (receipt.added || []).find((a) => a.key === NODE + CENTER_KEY)?.noteId
    const forget = (receipt.added || []).filter((a) => a.noteId === centerId || (a.kind === 'connector' && centerId && a.noteId.startsWith(centerId + '->'))).map((a) => a.noteId)
    // notes it removed are back on the slate: the agent's again
    const back = (receipt.removedRows || []).filter((row) => row.owner !== 'person')
    if (forget.length || back.length) await store.notes.save(session.id, session.slateId, back, forget)
    return { ok: true }
  }

  /**
   * Takes back the session's newest update not undone yet: each save of that window, as its own
   * principal. → { ok, receiptId, summary?, code?, message }
   */
  async function undoNow({ sessionId, userId }) {
    const session = await sessionOf(sessionId, userId)
    if (!session) return { ok: false, receiptId: null, code: 'not_found', message: UPDATE_WORDS.notYours }
    const receipt = await store.receipts.newest(sessionId)
    if (!receipt) return { ok: false, receiptId: null, code: 'nothing_to_undo', message: UPDATE_WORDS.nothingToUndo }
    const out = await undoReceipt(session, receipt)
    if (!out.ok) return { ok: false, receiptId: null, code: out.code, message: out.message || UPDATE_WORDS.undoPaused }
    if (audit?.undone) await Promise.resolve(audit.undone({ slate: { _id: session.shareId || session.slateId }, orgId: session.orgId, count: 1, actor: { kind: 'person', userId } })).catch(() => {})
    return { ok: true, receiptId: receipt._id, summary: receipt.summary, message: UPDATE_WORDS.undone }
  }

  /**
   * Takes back every update of the session, newest first, each as its own window's principal,
   * stopping at one a person changed something of since. → { ok, count, stoppedAt, code?, message }
   */
  async function undoAllNow({ sessionId, userId }) {
    const session = await sessionOf(sessionId, userId)
    if (!session) return { ok: false, count: 0, stoppedAt: null, code: 'not_found', message: UPDATE_WORDS.notYours }
    let count = 0
    let stoppedAt = null
    let code = null
    let boards = 0
    for (;;) {
      const receipt = await store.receipts.newest(sessionId)
      if (!receipt) break
      const out = await undoReceipt(session, receipt, { strict: true })
      if (!out.ok) {
        code = out.code
        stoppedAt = out.code === 'changed' ? receipt._id : null
        break
      }
      count += 1
      boards += (receipt.boardsAdded || []).length
    }
    if (count && audit?.undone) await Promise.resolve(audit.undone({ slate: { _id: session.shareId || session.slateId }, orgId: session.orgId, count, actor: { kind: 'person', userId } })).catch(() => {})
    if (code === 'agents_paused') return { ok: count > 0, count, stoppedAt: null, code, message: count ? `${UPDATE_WORDS.undoneSome(count)} ${UPDATE_WORDS.undoPaused}` : UPDATE_WORDS.undoPaused }
    if (code === 'mismatch') return { ok: count > 0, count, stoppedAt: null, code, message: UPDATE_WORDS.undoMismatch }
    if (code === 'edit_too_large') return { ok: count > 0, count, stoppedAt: null, code, message: count ? UPDATE_WORDS.undoTooLargeAfter(count) : UPDATE_WORDS.undoTooLarge }
    if (!count && !code) return { ok: false, count: 0, stoppedAt: null, code: 'nothing_to_undo', message: UPDATE_WORDS.nothingToUndo }
    const words = code === 'changed' ? UPDATE_WORDS.undoneSome(count) : UPDATE_WORDS.undoneAll(count)
    return { ok: count > 0, count, stoppedAt, ...(code && { code }), message: boards ? `${words} ${UPDATE_WORDS.boardsStay}` : words }
  }

  /**
   * After people resumed agents on the slate: one save of everything heard meanwhile.
   * → { ok, receiptId, code?, message }
   */
  async function catchUpNow({ sessionId, userId }) {
    const session = await sessionOf(sessionId, userId)
    if (!session) return { ok: false, receiptId: null, code: 'not_found', message: UPDATE_WORDS.notYours }
    if (await slates.paused(session.slateId)) return { ok: false, receiptId: null, code: 'agents_paused', message: UPDATE_WORDS.catchUpPaused }
    const rows = await store.ledger.rows(sessionId)
    const seq = (await store.sessions.nextSeq(sessionId)) ?? 1
    const saved = await saveWindow(session, rows, seq, { kind: 'catch-up' })
    if (saved.outcome === 'paused') return { ok: false, receiptId: null, code: 'agents_paused', message: UPDATE_WORDS.catchUpPaused }
    if (saved.outcome === 'carried') return { ok: false, receiptId: null, code: 'slate_changed', message: UPDATE_WORDS.slateChanged }
    await store.sessions.setPlace(sessionId, { agents: 'live' })
    if (saved.outcome === 'unchanged' || saved.outcome === 'gone') return { ok: true, receiptId: null, message: UPDATE_WORDS.nothingToCatchUp }
    return { ok: true, receiptId: saved.receipt._id, summary: saved.receipt.summary, counts: saved.receipt.counts, message: UPDATE_WORDS.caughtUp }
  }

  /**
   * A typed instruction (steering.mjs): read into a ledger edit, saved as one update of its own.
   * at: when in the call (ms). → { ok, intent, message, receiptId, code? }
   */
  async function instructNow({ sessionId, userId, text, at = 0 }) {
    const session = await sessionOf(sessionId, userId)
    if (!session) return { ok: false, intent: 'none', receiptId: null, code: 'not_found', message: UPDATE_WORDS.notYours }
    const rows = await store.ledger.rows(sessionId)
    const read = await readInstruction({ text, rows, ai: ai(session), at, now: now() })
    if (!read.changed) return { ok: false, intent: read.intent, receiptId: null, code: read.refused ? 'unavailable' : 'no_change', message: read.message }
    await store.ledger.save(sessionId, read.upserts)
    const place = await store.sessions.place(sessionId)
    // while people paused agents the edit waits in the ledger: the catch-up saves it
    if (place.agents !== 'live') return { ok: true, intent: read.intent, receiptId: null, code: 'agents_paused', message: `${read.message} ${UPDATE_WORDS.catchUpPaused}` }
    const seq = (await store.sessions.nextSeq(sessionId)) ?? 1
    const saved = await saveWindow(session, await store.ledger.rows(sessionId), seq, { kind: 'steer', ledgerBefore: read.before })
    if (saved.outcome === 'paused') return { ok: true, intent: read.intent, receiptId: null, code: 'agents_paused', message: `${read.message} ${UPDATE_WORDS.catchUpPaused}` }
    if (saved.outcome === 'carried') return { ok: true, intent: read.intent, receiptId: null, code: 'slate_changed', message: `${read.message} ${UPDATE_WORDS.slateChanged}` }
    return { ok: true, intent: read.intent, receiptId: saved.receipt?._id ?? null, summary: saved.receipt?.summary, counts: saved.receipt?.counts, message: read.message }
  }

  /**
   * The call ended: the tidy pass and the recap, saved as one final update.
   * → { ok, receiptId, source?, code? }
   */
  async function finish(session, { reason = 'ended' } = {}) {
    if (!RECAP_REASONS.includes(reason)) return { ok: false, receiptId: null, code: 'not_ended' }
    const rows = await store.ledger.rows(session.id)
    if (!rows.some(isOpen)) return { ok: false, receiptId: null, code: 'empty' }
    const place = await store.sessions.place(session.id)
    if (place.agents === 'paused' && (await slates.paused(session.slateId))) return { ok: false, receiptId: null, code: 'agents_paused' }
    const owned = await store.notes.owned(session.id, session.slateId)
    const agentOwned = new Set([...owned.values()].filter((row) => row.owner !== 'person' && row.kind === 'note').map(ledgerKeyOf).filter(Boolean))
    const tidy = tidyLedger(rows, { agentOwned })
    const was = new Map(rows.map((row) => [row.key, row]))
    const ledgerBefore = tidy.upserts.map((row) => was.get(row.key) || { key: row.key, absent: true })
    if (tidy.upserts.length) await store.ledger.save(session.id, tidy.upserts)
    const { recap, source } = await runRecap({ rows: tidy.rows, ai: ai(session) })
    const seq = (await store.sessions.nextSeq(session.id)) ?? 1
    const saved = await saveWindow(session, await store.ledger.rows(session.id), seq, { kind: 'recap', recap, ledgerBefore })
    return { ok: Boolean(saved.receipt), receiptId: saved.receipt?._id ?? null, source, summary: saved.receipt?.summary, counts: saved.receipt?.counts, outcome: saved.outcome }
  }

  /** The sink one CallSession feeds (session.mjs pipelineFor). session: its sessionView. */
  function open({ session, emit = () => {}, isOut = null, refreshOuts = null }) {
    const window = createWindow(windowTiming(config().window))
    const agent = ai(session)
    const me = { id: session.id, starterId: session.starterId, slateId: session.slateId, shareId: session.shareId ?? null, orgId: session.orgId ?? null }
    let chain = Promise.resolve()
    let windows = 0
    let ended = false
    let localSeq = 0
    // a window whose save did not land (carried): the next window saves even when it adds nothing
    let owing = false
    const say = (type, fields) => {
      try {
        emit(type, fields)
      } catch (error) {
        log.warn?.(`[live] ${me.id}: ${type} not sent: ${error?.message}`)
      }
    }
    // work that changes the slate runs one at a time, in order (windows, instructions, undo, the recap),
    // and with the session's lease, so an action through another server waits its turn too
    const queue = (fn) => {
      const run = chain.then(() => exclusive(me.id, fn))
      chain = run.catch((error) => log.error?.(`[live] ${me.id}: ${error?.message}`))
      return run
    }
    // an action's answer, or the busy answer when the lease could not be had
    const queued = (fn, busy = {}) => queue(fn).catch((error) => {
      if (error instanceof LeaseBusy) return busyAnswer(busy)
      throw error
    })

    // a speaker who opted out after a window closed (the page's choice is read every few seconds):
    // their lines from that moment leave the window before anything reads it
    async function heardOf(win) {
      if (!isOut) return win
      if (refreshOuts) await Promise.resolve(refreshOuts()).catch((error) => log.warn?.(`[live] ${me.id}: opt-outs not read: ${error?.message}`))
      const lines = win.lines.filter((line) => !(line.speaker && isOut(line.speaker, line.t0)))
      if (lines.length === win.lines.length) return win
      return Object.freeze({ ...win, lines: Object.freeze(lines), speakers: Object.freeze([...new Set(lines.map((l) => l.speaker).filter(Boolean))]) })
    }

    async function processWindow(closed) {
      const t0 = now()
      const win = await heardOf(closed)
      const rows = await store.ledger.rows(me.id)
      const folded = win.lines.length ? await foldWindow({ window: win, rows, ai: agent }) : { upserts: [] }
      if (folded.upserts.length) await store.ledger.save(me.id, folded.upserts)
      const foldMs = now() - t0
      windows += 1
      let saveMs = 0
      try {
        if (!folded.upserts.length && !owing) return
        const place = await store.sessions.place(me.id)
        if (place.agents === 'paused') {
          // folding goes on; once people resume agents, one catch-up is offered (once)
          if (!(await slates.paused(me.slateId))) {
            await store.sessions.setPlace(me.id, { agents: 'resumable' })
            say('notice', { reason: 'catch-up', seconds: 0 })
          }
          return
        }
        if (place.agents === 'resumable') return
        localSeq += 1
        const seq = (await store.sessions.nextSeq(me.id)) ?? localSeq
        const ledger = folded.upserts.length ? await store.ledger.rows(me.id) : rows
        const saved = await saveWindow(me, ledger, seq)
        saveMs = saved.saveMs
        owing = saved.outcome === 'carried'
        if (saved.outcome === 'paused') say('notice', { reason: 'agents-paused', seconds: 0 })
        if (saved.receipt) say('saved', { receiptId: saved.receipt._id, summary: saved.receipt.summary, counts: saved.receipt.counts })
      } finally {
        await Promise.resolve(store.sessions.latency(me.id, { foldMs, saveMs, e2eMs: now() - win.openedAt })).catch(() => {})
      }
    }

    function closeWindow() {
      const win = window.close(now())
      if (win) queue(() => processWindow(win)).catch((error) => log.error?.(`[live] ${me.id}: window ${win.seq} failed: ${error?.message}`))
      return chain
    }
    const ticker = setTick(() => { if (!ended && window.due(now())) closeWindow() }, PIPELINE_TIMING.tickMs)

    const sink = {
      starterId: me.starterId,
      segment(seg) {
        if (ended) return
        window.add(seg, now())
        if (window.due(now())) closeWindow()
      },
      // a moment the agent could not hear: what came before is a window of its own. With note (a
      // stream that dropped and cannot carry on), the moment is a note on the slate too.
      gap({ at = 0, note = false, wallAt = null, timeZone = null } = {}) {
        if (ended) return chain
        closeWindow()
        if (!note || !store.sessions.addGap) return chain
        return queue(async () => {
          await store.sessions.addGap(me.id, { at: Math.max(0, Math.round(Number(at) || 0)), text: gapLine({ at: wallAt ?? now(), timeZone }) })
          localSeq += 1
          const seq = (await store.sessions.nextSeq(me.id)) ?? localSeq
          const saved = await saveWindow(me, await store.ledger.rows(me.id), seq, { kind: 'gap' })
          if (saved.receipt) say('saved', { receiptId: saved.receipt._id, summary: saved.receipt.summary, counts: saved.receipt.counts })
        })
      },
      // a speaker opted out at atMs (from the call's start): their lines from then on leave the open window
      optout(label, atMs = null) {
        window.drop(label, atMs)
      },
      // a typed instruction: after what was heard before it, as one update of its own
      async instruct(text, { at = 0 } = {}) {
        if (ended) return { ok: false, intent: 'none', receiptId: null, message: STEER_WORDS.notListening }
        closeWindow()
        const out = await queued(() => instructNow({ sessionId: me.id, userId: me.starterId, text, at }), { intent: 'none' })
        say('steered', { ok: Boolean(out?.ok), intent: out?.intent || 'none', message: String(out?.message || STEER_WORDS.none).slice(0, LIMITS.message) })
        if (out?.receiptId) say('saved', { receiptId: out.receiptId, summary: out.summary, counts: out.counts })
        return out
      },
      async undo() {
        const out = await queued(() => undoNow({ sessionId: me.id, userId: me.starterId }))
        say('undone', { ok: out.ok, receiptId: out.receiptId ?? null, message: out.message })
        return out
      },
      async undoAll() {
        const out = await queued(() => undoAllNow({ sessionId: me.id, userId: me.starterId }), { count: 0, stoppedAt: null })
        say('undone', { ok: out.ok, receiptId: null, message: String(out.message).slice(0, LIMITS.message) })
        return out
      },
      async catchUp() {
        const out = await queued(() => catchUpNow({ sessionId: me.id, userId: me.starterId }))
        if (out.receiptId) say('saved', { receiptId: out.receiptId, summary: out.summary, counts: out.counts })
        else say('undone', { ok: out.ok, receiptId: null, message: out.message })
        return out
      },
      // the session ends: the last window, then (for a call that ended: the session's reason, as
      // RECAP_REASONS) the tidy pass and the recap. Without a reason the pipeline only stops.
      async end({ reason = null } = {}) {
        if (ended) return chain
        ended = true
        clearTick(ticker)
        closeWindow()
        // once the last of its work is done, an action goes through the lease alone
        const gone = () => { if (sinks.get(me.id) === sink) sinks.delete(me.id) }
        if (!RECAP_REASONS.includes(reason)) return chain.finally(gone)
        const out = await queue(() => finish(me, { reason })).catch((error) => {
          log.error?.(`[live] ${me.id}: the recap failed: ${error?.message}`)
          return null
        })
        if (out?.receiptId) say('saved', { receiptId: out.receiptId, summary: out.summary, counts: out.counts })
        return chain.finally(gone)
      },
      windows: () => windows,
      // the test's clock: closes a window that is due now, and waits for the work
      tick() {
        if (!ended && window.due(now())) closeWindow()
        return chain
      },
      flush: () => closeWindow(),
    }
    sinks.set(me.id, sink)
    return sink
  }

  // An action on a session (live.undo, live.undoAll, live.catchUp, live.instruct, from any page or
  // server): the session's own queue when this server runs it, else the session's lease.
  const routed = (method, now_, busy = {}) => async (args) => {
    const sink = sinks.get(args?.sessionId)
    if (sink && sink.starterId === args.userId) {
      return method === 'instruct' ? sink.instruct(args.text, { at: args.at ?? 0 }) : sink[method]()
    }
    try {
      return await exclusive(args?.sessionId, () => now_(args))
    } catch (error) {
      if (error instanceof LeaseBusy) return busyAnswer(busy)
      throw error
    }
  }
  const undo = routed('undo', (args) => undoNow(args))
  const undoAll = routed('undoAll', (args) => undoAllNow(args), { count: 0, stoppedAt: null })
  const catchUp = routed('catchUp', (args) => catchUpNow(args))
  const instruct = routed('instruct', (args) => instructNow(args), { intent: 'none' })

  /**
   * A session whose server stopped and that no server took over (a move never resumed, a Zoom call
   * paused and never started again): its recap, as the call ended. → finish's answer, or busy
   */
  async function finalize(sessionId) {
    const row = await store.sessions.get(sessionId)
    if (!row?.userId || sinks.has(sessionId)) return { ok: false, receiptId: null, code: 'not_found' }
    const session = { id: sessionId, starterId: row.userId, slateId: row.slateId, shareId: row.shareId ?? null, orgId: row.orgId ?? null }
    try {
      return await exclusive(sessionId, () => finish(session, { reason: 'ended' }))
    } catch (error) {
      if (error instanceof LeaseBusy) return busyAnswer()
      throw error
    }
  }

  /**
   * A past call into the slate (Zoom's transcript after the meeting): segments (input.mjs, final,
   * in order) in windows of IMPORT_LIMITS.lines, each folded and saved as one update, then the recap.
   * session: { id, starterId, slateId } with its liveSessions row made. → { ok, windows, updates, recap, code? }
   */
  async function importCall({ session, segments = [] }) {
    const agent = ai(session)
    const lines = segments.filter((seg) => seg?.final && String(seg.text || '').trim())
    let windows = 0
    let updates = 0
    for (let i = 0; i < lines.length && windows < IMPORT_LIMITS.windows; i += IMPORT_LIMITS.lines) {
      const chunk = lines.slice(i, i + IMPORT_LIMITS.lines)
      const at = now()
      const win = Object.freeze({
        seq: windows + 1,
        lines: chunk.map((seg) => Object.freeze({ speaker: seg.speakerLabel || null, text: String(seg.text).trim(), t0: seg.t0, t1: seg.t1 })),
        openedAt: at, lastAt: at, closedAt: at,
        startMs: Math.min(...chunk.map((seg) => seg.t0)), endMs: Math.max(...chunk.map((seg) => seg.t1)),
        speakers: [...new Set(chunk.map((seg) => seg.speakerLabel).filter(Boolean))],
      })
      windows += 1
      const rows = await store.ledger.rows(session.id)
      const folded = await foldWindow({ window: win, rows, ai: agent, config: { maxNew: IMPORT_LIMITS.maxNew } })
      if (!folded.upserts.length) continue
      await store.ledger.save(session.id, folded.upserts)
      const seq = (await store.sessions.nextSeq(session.id)) ?? windows
      const saved = await saveWindow(session, await store.ledger.rows(session.id), seq, { kind: 'import' })
      if (saved.outcome === 'paused') return { ok: updates > 0, windows, updates, recap: false, code: 'agents_paused' }
      if (saved.outcome === 'gone') return { ok: false, windows, updates, recap: false, code: 'not_found' }
      if (saved.receipt) updates += 1
    }
    const recap = await finish(session, { reason: 'ended' }).catch((error) => {
      log.error?.(`[live] ${session.id}: the recap failed: ${error?.message}`)
      return null
    })
    if (recap?.receiptId) updates += 1
    return { ok: updates > 0, windows, updates, recap: Boolean(recap?.receiptId), ...(!updates && { code: lines.length ? 'nothing_found' : 'empty' }) }
  }

  return { open, undo, undoAll, catchUp, instruct, finish, finalize, saveWindow, importCall, running: (sessionId) => sinks.has(sessionId) }
}
