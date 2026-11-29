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
// Undo (undo, live.undo): the newest receipt not undone, every save of it taken back with slates.undo
// as that window's principal: one window, one undoable action. While people paused agents, undo is
// refused in words that say so. What an undone window added is the person's choice from then on:
// its rows are tombstoned and never added again.
// Latency, per window, in liveSessions (numbers only): fold ms, save ms, and end to end (from the
// window's first sentence to its notes saved). Targets: p50 10 s, p95 20 s.
// The ledger, the agent's notes, the receipts and where the session is are in the database, so undo
// and catch up work from any server. Nothing said is stored: windows live only in memory here.
import { createWindow, windowTiming } from '../../live/window.mjs'
import { foldWindow } from '../../live/fold.mjs'
import { tombstone } from '../../live/ledger.mjs'
import { CENTER_KEY, desiredFromLedger } from '../../live/desired.mjs'
import { UPDATE_WORDS } from '../../common/live/words.mjs'
import { LIMITS } from '../../common/live/protocol.mjs'
import { reconcileSlate, connectorId } from '../recipes/reconcile.mjs'
import { touchedSince } from '../recipes/ownership.mjs'
import { livePrincipal, liveTokenId } from './principal.mjs'

export const LIVE_PREFIX = 'lv'
export const PIPELINE_TIMING = Object.freeze({ tickMs: 500, attempts: 2 })
const NODE = 'node:'

const meetingTopic = (name) => {
  const text = String(name || '').trim()
  return !text || /^untitled( slate)?$/i.test(text) ? 'This call' : text
}
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

/** The words a saved window's receipt carries ("Added 3 notes and updated 1"). */
export function summaryOf(stats) {
  const parts = []
  if (stats.added) parts.push(`added ${plural(stats.added, 'note', 'notes')}`)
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

/**
 * deps: {
 *   slates      slates.mjs createLiveSlates (read, events, paused, apply, undo)
 *   presence?   { plan(principal, slate, steps), end(runId, outcome) } (server/presence)
 *   ai(session) → fold.mjs's ai for the session: { text, complete, userId }
 *   store       { ledger, notes, receipts, sessions } (store.mjs: pipeline and sessionRecord)
 *   config()    liveConfig now (its window timing)
 *   clock?      { now, setInterval, clearInterval }
 *   log?
 * }
 * → { open({ session, emit }) → sink, undo({ sessionId, userId }), catchUp({ sessionId, userId }), saveWindow (tests) }
 */
export function createLivePipeline({ slates, presence = null, ai, store, config, clock = {}, log = console }) {
  const now = clock.now || Date.now
  const setTick = clock.setInterval || setInterval
  const clearTick = clock.clearInterval || clearInterval

  /**
   * The ledger saved to the slate as one window's update. session: { id, starterId, slateId }.
   * → { outcome: 'saved' | 'unchanged' | 'paused' | 'carried' | 'gone', receipt?, saveMs }
   */
  async function saveWindow(session, rows, seq) {
    const started = now()
    const tokenId = liveTokenId(session.id)
    for (let attempt = 0; attempt < PIPELINE_TIMING.attempts; attempt += 1) {
      const read = await slates.read(session.slateId)
      if (!read) return { outcome: 'gone', saveMs: now() - started }
      const place = await store.sessions.place(session.id)
      const since = place.lastRevision ?? read.revision
      const owned = await store.notes.owned(session.id, session.slateId)
      const before = new Map([...owned].map(([id, row]) => [id, { ...row }]))
      const events = place.lastRevision === null ? [] : await slates.events(session.slateId, since)
      const touched = touchedSince(events, session.slateId, since, tokenId)
      const desired = desiredFromLedger(rows, { meetingTopic: meetingTopic(read.name) })
      const result = reconcileSlate({
        desired, current: read.slate, owned, touched, waiting: new Set(), prefix: LIVE_PREFIX, instanceId: session.id, slateId: session.slateId,
        source: 'the call', now: new Date(now()),
      })
      // a note a person deleted: its row is tombstoned, never added again
      const deleted = result.ownedUpdates
        .filter((row) => row.owner === 'person' && (row.personProps || []).includes('deleted') && before.get(row.noteId)?.owner !== 'person')
        .map(ledgerKeyOf).filter(Boolean)
      if (deleted.length) await store.ledger.save(session.id, tombstone(rows, deleted).upserts)
      if (!result.plans.length) {
        await store.notes.save(session.id, session.slateId, result.ownedUpdates, result.ownedRemovals)
        await store.sessions.setPlace(session.id, { lastRevision: read.revision })
        return { outcome: 'unchanged', saveMs: now() - started }
      }
      const runId = `${session.id}:w${seq}`
      const principal = livePrincipal({ id: session.id, starterId: session.starterId }, runId)
      const slateRef = { _id: session.slateId, shareId: read.shareId }
      if (presence?.plan) {
        const steps = [result.stats.added ? `Adding ${plural(result.stats.added, 'note', 'notes')}` : 'Updating notes', 'Connecting ideas', 'Done']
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
      const addedIds = new Set(savedPlans.flatMap((plan) => plan.operations.filter((op) => op.kind === 'add_nodes' || op.kind === 'connect_nodes').flatMap((op) => op.ids || [])))
      const added = updates.filter((row) => addedIds.has(row.noteId) && !before.has(row.noteId)).map((row) => ({ noteId: row.noteId, key: row.key, kind: row.kind }))
      const counts = partial
        ? { added: added.filter((a) => a.kind === 'note').length, updated: 0, removed: 0 }
        : { added: result.stats.added, updated: result.stats.updated, removed: result.stats.removed }
      const receipt = {
        _id: `${session.id}:${seq}`, sessionId: session.id, slateId: session.slateId, windowSeq: seq, runId, operationRunIds: runs,
        revision, summary: summaryOf(counts), counts, added, at: new Date(now()),
      }
      await store.receipts.insert(receipt)
      await store.sessions.setPlace(session.id, { lastRevision: revision, ...(stop === 'paused' && { agents: 'paused' }) })
      if (presence?.end) await Promise.resolve(presence.end(runId, 'done')).catch(() => {})
      return { outcome: stop === 'paused' ? 'paused' : stop === 'changed' ? 'carried' : 'saved', receipt, saveMs: now() - started }
    }
    return { outcome: 'carried', saveMs: now() - started }
  }

  async function sessionOf(sessionId, userId) {
    const row = await store.sessions.get(sessionId)
    if (!row || !row.userId || row.userId !== userId) return null
    return { id: sessionId, starterId: row.userId, slateId: row.slateId, shareId: row.shareId ?? null }
  }

  /**
   * Takes back the session's newest update not undone yet: each save of that window, as its own
   * principal. → { ok, receiptId, summary?, code?, message }
   */
  async function undo({ sessionId, userId }) {
    const session = await sessionOf(sessionId, userId)
    if (!session) return { ok: false, receiptId: null, code: 'not_found', message: UPDATE_WORDS.notYours }
    const receipt = await store.receipts.newest(sessionId)
    if (!receipt) return { ok: false, receiptId: null, code: 'nothing_to_undo', message: UPDATE_WORDS.nothingToUndo }
    const read = session.shareId ? null : await slates.read(session.slateId)
    const shareId = session.shareId || read?.shareId
    const principal = livePrincipal({ id: sessionId, starterId: session.starterId }, receipt.runId)
    for (const runId of [...receipt.operationRunIds].reverse()) {
      try {
        const body = await slates.undo(principal, shareId)
        if (body?.undone && body.undone !== runId) log.warn?.(`[live] ${sessionId}: undo took back ${body.undone}, not ${runId}`)
      } catch (error) {
        const code = codeOf(error)
        if (code === 'agents_paused') return { ok: false, receiptId: null, code: 'agents_paused', message: UPDATE_WORDS.undoPaused }
        if (code === 'nothing_to_undo') break
        throw error
      }
    }
    await store.receipts.undone(receipt._id, now())
    // what the window added is the person's call from now on: its rows never come back; the center
    // (and its lines) come back with the next note, so the map keeps its middle
    const rows = await store.ledger.rows(sessionId)
    const keys = (receipt.added || []).map(ledgerKeyOf).filter(Boolean)
    if (keys.length) await store.ledger.save(sessionId, tombstone(rows, keys).upserts)
    const centerId = (receipt.added || []).find((a) => a.key === NODE + CENTER_KEY)?.noteId
    const forget = (receipt.added || []).filter((a) => a.noteId === centerId || (a.kind === 'connector' && centerId && a.noteId.startsWith(centerId + '->'))).map((a) => a.noteId)
    if (forget.length) await store.notes.save(sessionId, session.slateId, [], forget)
    return { ok: true, receiptId: receipt._id, summary: receipt.summary, message: UPDATE_WORDS.undone }
  }

  /**
   * After people resumed agents on the slate: one save of everything heard meanwhile.
   * → { ok, receiptId, code?, message }
   */
  async function catchUp({ sessionId, userId }) {
    const session = await sessionOf(sessionId, userId)
    if (!session) return { ok: false, receiptId: null, code: 'not_found', message: UPDATE_WORDS.notYours }
    if (await slates.paused(session.slateId)) return { ok: false, receiptId: null, code: 'agents_paused', message: UPDATE_WORDS.catchUpPaused }
    const rows = await store.ledger.rows(sessionId)
    const seq = (await store.sessions.nextSeq(sessionId)) ?? 1
    const saved = await saveWindow(session, rows, seq)
    if (saved.outcome === 'paused') return { ok: false, receiptId: null, code: 'agents_paused', message: UPDATE_WORDS.catchUpPaused }
    if (saved.outcome === 'carried') return { ok: false, receiptId: null, code: 'slate_changed', message: UPDATE_WORDS.slateChanged }
    await store.sessions.setPlace(sessionId, { agents: 'live' })
    if (saved.outcome === 'unchanged' || saved.outcome === 'gone') return { ok: true, receiptId: null, message: UPDATE_WORDS.nothingToCatchUp }
    return { ok: true, receiptId: saved.receipt._id, summary: saved.receipt.summary, counts: saved.receipt.counts, message: UPDATE_WORDS.caughtUp }
  }

  /** The sink one CallSession feeds (session.mjs pipelineFor). session: its sessionView. */
  function open({ session, emit = () => {} }) {
    const window = createWindow(windowTiming(config().window))
    const agent = ai(session)
    const me = { id: session.id, starterId: session.starterId, slateId: session.slateId }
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

    async function processWindow(win) {
      const t0 = now()
      const rows = await store.ledger.rows(me.id)
      const folded = await foldWindow({ window: win, rows, ai: agent })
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
      if (win) {
        chain = chain.then(() => processWindow(win)).catch((error) => log.error?.(`[live] ${me.id}: window ${win.seq} failed: ${error?.message}`))
      }
      return chain
    }
    const ticker = setTick(() => { if (!ended && window.due(now())) closeWindow() }, PIPELINE_TIMING.tickMs)

    return {
      segment(seg) {
        if (ended) return
        window.add(seg, now())
        if (window.due(now())) closeWindow()
      },
      // a moment the agent could not hear: what came before is a window of its own
      gap() {
        if (!ended) closeWindow()
      },
      optout(label) {
        window.drop(label)
      },
      // typed instructions are steering's (call.steer), a part of its own
      instruct: async () => ({ ok: false }),
      async undo() {
        await chain
        const out = await undo({ sessionId: me.id, userId: me.starterId })
        say('undone', { ok: out.ok, receiptId: out.receiptId ?? null, message: out.message })
        return out
      },
      async catchUp() {
        await chain
        const out = await catchUp({ sessionId: me.id, userId: me.starterId })
        if (out.receiptId) say('saved', { receiptId: out.receiptId, summary: out.summary, counts: out.counts })
        else say('undone', { ok: out.ok, receiptId: null, message: out.message })
        return out
      },
      async end() {
        if (ended) return chain
        ended = true
        clearTick(ticker)
        closeWindow()
        return chain
      },
      windows: () => windows,
      // the test's clock: closes a window that is due now, and waits for the work
      tick() {
        if (!ended && window.due(now())) closeWindow()
        return chain
      },
      flush: () => closeWindow(),
    }
  }

  return { open, undo, catchUp, saveWindow }
}
