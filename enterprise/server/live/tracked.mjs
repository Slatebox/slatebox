// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// The server half of a call's tracked actions and meeting memory (enterprise/live/tracked.mjs):
//   list     live.actions.list: the slate's action table, across every call the agent listened to there
//   update   live.actions.update: an action's status (its card moved to To do, Doing or Done on the Action
//            items board), owner or due date (the ledger row and the card's words), saved as the caller,
//            never as the Slatebox agent: a card a person or their agent changed is theirs from then on
//            (the call's later updates leave it as they set it)
//   push     live.actions.push: a few actions sent to an issue tracker invited on the slate (its
//            connection), through the outside agents' own ask (enterprise/server/service.mjs call): the
//            issues land as action cards that wait for Approve. Each action a card was proposed for
//            remembers it (ledger row data.pushed: the tracker's name, the card, when), so the next push
//            sends the next ones.
//   history  live.history: the slate's calls, newest first, and the points that answer a question
// Who may: someone who can edit the slate (people, and their agents with a token). What it reads is
// the ledger's paraphrases, never a transcript; a call whose retention passed has no rows left.
// Dependencies are injected (meteor.js wires the real ones; the tests pass fakes).
import { isOpen } from '../../live/ledger.mjs'
import {
  ACTION_STATUSES, MEMORY_LIMITS, actionLabel, actionTable, laneFor, matchCards, matchOwner, meetingMemory, parseActionId, pushRequest, statusOfLane, toPush,
} from '../../live/tracked.mjs'
import { LiveError } from './open.mjs'

export const TRACKED_LIMITS = Object.freeze({ sessions: 50, leaseMs: 30_000, leaseWaitMs: 30_000, leaseStepMs: 200 })
// The outside agents that can open an issue: their gallery cards' create-issue change (gallery.mjs).
export const TRACKER_WRITE = 'create-issue'
const ACTIONS_BOARD = 'actions'

export const TRACKED_WORDS = Object.freeze({
  noSlate: 'That slate is not there, or it is not shared with you.',
  noEdit: 'You need to be able to edit this slate to track its actions.',
  noAction: 'That action is not on this slate any more.',
  nothing: 'Nothing to change: say a status, an owner or a due date.',
  notOnBoard: 'This action has no card on the Action items board, so it has no status to change. Its owner and due date can still change.',
  noLane: 'The Action items board has no lane for that status any more.',
  busy: 'The agent is saving an update of this call. Try again in a moment.',
  changed: 'The board changed while saving. Try again.',
  agentsOff: 'Outside agents are turned off on this server, so actions cannot be sent to a tracker here.',
  notTracker: 'That agent cannot open issues. Invite Linear, Jira, GitHub or GitLab from + Invite agent, then send the actions to it.',
  notHere: 'That agent is not on this slate. Invite it from + Invite agent first.',
  nonePending: 'Every action here is done or already sent. Name the ones to send again.',
  pushed: (n, system) => `${n === 1 ? 'One issue waits' : `${n} issues wait`} on the slate for your approval before ${system} makes ${n === 1 ? 'it' : 'them'}.`,
  noCards: (system) => `${system} did not propose an issue for these. Say where they go (a team or repository) and try again.`,
})

/**
 * deps: {
 *   findSlate({ shareId }) → slate doc ({ _id, shareId, userId }) | null
 *   canEdit(userId, slate) → boolean
 *   sessions: { onSlate(slateId, limit) → [{ _id, userId, orgId, startedAt, endedAt }], lease(id, holder, ms), release(id, holder) }
 *   ledger: { rows(sessionId), save(sessionId, rows) }
 *   recap(sessionId) → the recap receipt ({ recap: { summary } }) | null
 *   notes: { findBoard(slateId, key) → { noteId } | null, boardRows(slateId, boardKey) → [{ instanceId, noteId, key, kind }] }
 *   slates: createLiveSlates's ({ read, board, boardEdits })
 *   members(orgId) → [{ userId, name, email }]
 *   nameOf(userId) → first name | null
 *   connectors() → the outside agents' service ({ list, call }) | null
 *   trackerCards() → the gallery ids whose card can open an issue (Set)
 *   now, sleep
 * }
 */
export function createLiveTracked({ findSlate, canEdit, sessions, ledger, recap = async () => null, notes, slates, members = async () => [], nameOf = async () => null, connectors = () => null, trackerCards = () => new Set(), now = Date.now, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  async function editable(principal, shareId) {
    const slate = typeof shareId === 'string' && shareId ? await findSlate({ shareId }) : null
    if (!slate) throw new LiveError('not_found', TRACKED_WORDS.noSlate, 404)
    if (!principal?.userId || !(await canEdit(principal.userId, slate))) throw new LiveError('forbidden', TRACKED_WORDS.noEdit, 403)
    return slate
  }

  // the slate's calls with their ledgers, newest first (calls with nothing left: retention passed, or nothing heard, are left out)
  async function meetingsOf(slate) {
    const rows = await sessions.onSlate(slate._id, TRACKED_LIMITS.sessions)
    const out = []
    for (const s of rows) {
      const ledgerRows = await ledger.rows(s._id)
      if (!ledgerRows.some(isOpen)) continue
      out.push({ sessionId: s._id, userId: s.userId, orgId: s.orgId || null, startedAt: s.startedAt || null, endedAt: s.endedAt || null, rows: ledgerRows })
    }
    return out
  }

  // the Action items board as it stands, with which card is which action and which lane is which status
  async function boardOf(slate) {
    const row = await notes.findBoard(slate._id, ACTIONS_BOARD)
    const board = row ? await slates.board(slate._id, row.noteId) : null
    if (!board) return { board: null, cardsBySession: new Map() }
    const kept = await notes.boardRows(slate._id, ACTIONS_BOARD)
    const laneStatus = new Map()
    const cardsBySession = new Map()
    for (const r of kept) {
      if (r.kind === 'lane' && typeof r.key === 'string') {
        const status = r.key.replace(/^lane:/, '')
        if (ACTION_STATUSES.includes(status)) laneStatus.set(r.noteId, status)
      } else if (r.kind === 'card' && typeof r.key === 'string' && r.key.startsWith('card:')) {
        if (!cardsBySession.has(r.instanceId)) cardsBySession.set(r.instanceId, new Map())
        cardsBySession.get(r.instanceId).set(r.key.slice(5), r.noteId)
      }
    }
    return { board: { ...board, laneStatus }, cardsBySession }
  }

  // the team the owners are matched in: the newest call's starter's team (meetings come newest first), else
  // the people who started calls here
  async function teamOf(meetings) {
    const orgId = meetings.find((m) => m.orgId)?.orgId || null
    if (orgId) return members(orgId)
    const starters = [...new Set(meetings.map((m) => m.userId).filter(Boolean))]
    return Promise.all(starters.map(async (userId) => ({ userId, name: (await nameOf(userId)) || '' })))
  }

  async function tableOf(slate) {
    const meetings = await meetingsOf(slate)
    const { board, cardsBySession } = await boardOf(slate)
    const team = meetings.length ? await teamOf(meetings) : []
    const table = actionTable(meetings.map((m) => ({ ...m, cards: cardsBySession.get(m.sessionId) || new Map() })), { board, members: team })
    return { meetings, board, cardsBySession, team, table }
  }

  // one change to a call's ledger at a time: the call's own lease (pipeline.mjs exclusive)
  async function withLease(sessionId, fn) {
    if (!sessions.lease) return fn()
    const holder = `${sessionId}:tracked:${now()}:${Math.random().toString(36).slice(2, 10)}`
    const until = now() + TRACKED_LIMITS.leaseWaitMs
    while (!(await sessions.lease(sessionId, holder, TRACKED_LIMITS.leaseMs))) {
      if (now() >= until) throw new LiveError('busy', TRACKED_WORDS.busy, 409)
      await sleep(TRACKED_LIMITS.leaseStepMs)
    }
    try {
      return await fn()
    } finally {
      await Promise.resolve(sessions.release(sessionId, holder)).catch(() => {})
    }
  }

  // the issue trackers invited on the slate that work now (where a push can go)
  async function trackersOn(principal, slate) {
    const service = connectors()
    if (!service?.list) return []
    const here = (await service.list(principal, { shareId: slate.shareId }).catch(() => null))?.connections || []
    return here.filter((c) => c.galleryId && trackerCards().has(c.galleryId) && c.status === 'active').map((c) => ({ connectionId: c.connectionId, name: String(c.name || '').slice(0, 40), mine: Boolean(c.mine) }))
  }

  async function list(principal, { shareId }) {
    const slate = await editable(principal, shareId)
    const { table, board, meetings } = await tableOf(slate)
    return { shareId: slate.shareId, meetings: meetings.length, board: Boolean(board), actions: table, trackers: table.length ? await trackersOn(principal, slate) : [] }
  }

  async function update(principal, { shareId, actionId, status, owner, due }) {
    const slate = await editable(principal, shareId)
    const id = parseActionId(actionId)
    if (!id) throw new LiveError('not_found', TRACKED_WORDS.noAction, 404)
    if (status === undefined && owner === undefined && due === undefined) throw new LiveError('invalid', TRACKED_WORDS.nothing, 400)
    const { meetings, board, cardsBySession, team } = await tableOf(slate)
    const meeting = meetings.find((m) => m.sessionId === id.sessionId)
    const row = meeting?.rows.find((r) => r.key === id.key && r.kind === 'action' && isOpen(r))
    if (!row) throw new LiveError('not_found', TRACKED_WORDS.noAction, 404)
    const cardId = cardsBySession.get(id.sessionId)?.get(id.key) || null
    const card = cardId && board ? board.cards.find((c) => c.id === cardId) : null
    if (status !== undefined && !card) throw new LiveError('not_on_board', TRACKED_WORDS.notOnBoard, 409)
    // the ledger: its owner and due date (empty clears), under the call's lease
    const words = (owner !== undefined || due !== undefined)
    let data = row.data
    if (words) {
      data = await withLease(id.sessionId, async () => {
        const fresh = (await ledger.rows(id.sessionId)).find((r) => r.key === id.key)
        if (!fresh || !isOpen(fresh)) throw new LiveError('not_found', TRACKED_WORDS.noAction, 404)
        const next = { ...fresh.data }
        if (owner !== undefined) { if (owner) next.owner = owner; else delete next.owner }
        if (due !== undefined) { if (due) next.due = due; else delete next.due }
        await ledger.save(id.sessionId, [{ ...fresh, data: next }])
        return next
      })
    }
    // the card: moved to the status's lane, its words with the new owner and due date
    const edits = []
    if (card) {
      if (status !== undefined) {
        const lane = laneFor(status, board)
        if (!lane) throw new LiveError('no_lane', TRACKED_WORDS.noLane, 409)
        if (card.laneId !== lane) edits.push({ kind: 'move_card', card: card.id, lane })
      }
      if (words) {
        const label = actionLabel(data.text, data.owner || null, data.due || null)
        if (label !== card.label) edits.push({ kind: 'rename_card', card: card.id, label })
      }
    }
    if (edits.length) {
      try {
        await slates.boardEdits(principal, {
          shareId: slate.shareId, boardId: board.boardId, edits, expectedRevision: board.revision,
          message: 'Updated an action from the call', idempotencyKey: `tracked:${principal.userId}:${actionId}:${board.revision}:${edits.map((e) => e.kind).join(',')}`,
        })
      } catch (error) {
        const code = error?.code || error?.body?.error?.code
        if (code === 'slate_changed') throw new LiveError('slate_changed', TRACKED_WORDS.changed, 409)
        throw error
      }
    }
    const member = data.owner ? matchOwner(data.owner, team) : null
    return {
      ok: true, actionId, text: data.text, owner: data.owner || null, ownerUserId: member?.userId || null, ownerName: member?.name || null, due: data.due || null,
      status: status !== undefined ? status : card ? statusOfLane(card.laneId, board) : null, moved: edits.some((e) => e.kind === 'move_card'), renamed: edits.some((e) => e.kind === 'rename_card'),
    }
  }

  async function push(principal, { shareId, connectionId, actionIds = null, where = '' }) {
    const slate = await editable(principal, shareId)
    const service = connectors()
    if (!service?.call || !service?.list) throw new LiveError('agents_off', TRACKED_WORDS.agentsOff, 409)
    const here = (await service.list(principal, { shareId: slate.shareId }))?.connections || []
    const agent = here.find((c) => c.connectionId === connectionId)
    if (!agent) throw new LiveError('not_found', TRACKED_WORDS.notHere, 404)
    if (!agent.galleryId || !trackerCards().has(agent.galleryId)) throw new LiveError('not_tracker', TRACKED_WORDS.notTracker, 400)
    const { table } = await tableOf(slate)
    const items = toPush(table, { actionIds })
    if (!items.length) throw new LiveError('nothing_to_push', TRACKED_WORDS.nonePending, 409)
    const request = pushRequest(items, { where })
    let answer
    try {
      answer = await service.call(principal, { connectionId, request })
    } catch (error) {
      // the outside agents' refusals (needs_sign_in, agents_paused, tools_changed, the meter's 402) keep their words
      if (Number.isInteger(error?.status) && typeof error?.code === 'string') throw new LiveError(error.code, error.message, error.status)
      throw error
    }
    const cards = Array.isArray(answer?.cards) ? answer.cards : []
    const matched = matchCards(items, cards)
    const at = new Date(now())
    // each action a card was proposed for remembers it (the next push sends the next ones)
    const bySession = new Map()
    for (const item of items) {
      const card = matched.get(item.actionId)
      if (!card) continue
      if (!bySession.has(item.sessionId)) bySession.set(item.sessionId, [])
      bySession.get(item.sessionId).push({ key: item.key, pushed: { system: String(agent.name || '').slice(0, 40), cardId: card.cardId || null, at } })
    }
    for (const [sessionId, marks] of bySession) {
      await withLease(sessionId, async () => {
        const rows = await ledger.rows(sessionId)
        const changed = marks.map(({ key, pushed }) => {
          const row = rows.find((r) => r.key === key && isOpen(r))
          return row ? { ...row, data: { ...row.data, pushed } } : null
        }).filter(Boolean)
        if (changed.length) await ledger.save(sessionId, changed)
      })
    }
    const left = table.filter((a) => a.status !== 'done' && !a.pushed && !matched.has(a.actionId)).length
    const system = agent.name || 'The tracker'
    return {
      ok: cards.length > 0,
      system,
      sent: items.map((item) => ({ actionId: item.actionId, text: item.text, cardId: matched.get(item.actionId)?.cardId || null })),
      cards: cards.map((c) => ({ cardId: c.cardId, label: c.label, state: c.state, title: c.preview?.title || null, ...(c.link && { link: c.link }) })),
      left,
      message: cards.length ? TRACKED_WORDS.pushed(cards.length, system) : (answer?.say || TRACKED_WORDS.noCards(system)),
    }
  }

  async function history(principal, { shareId, query = '', limit = MEMORY_LIMITS.defaultMeetings }) {
    const slate = await editable(principal, shareId)
    const meetings = (await meetingsOf(slate)).sort((a, b) => new Date(b.startedAt || 0) - new Date(a.startedAt || 0))
    const names = new Map()
    const shaped = []
    for (const m of meetings) {
      if (!names.has(m.userId)) names.set(m.userId, await nameOf(m.userId).catch(() => null))
      const theRecap = await recap(m.sessionId).catch(() => null)
      shaped.push({ ...m, startedBy: names.get(m.userId) || null, summary: theRecap?.recap?.summary || null })
    }
    // a question looks through every call kept; the answer lists the newest few
    const memory = meetingMemory(shaped, { query })
    const max = Math.max(1, Math.min(MEMORY_LIMITS.meetings, Number(limit) || MEMORY_LIMITS.defaultMeetings))
    return { shareId: slate.shareId, series: 'slate', meetings: memory.meetings.slice(0, max), total: memory.meetings.length, matches: memory.matches }
  }

  return { list, update, push, history }
}

/** The gallery ids whose card can open an issue (Linear, Jira, GitHub, GitLab...): their create-issue change. */
export const trackerIds = (cards = []) => new Set(cards.filter((c) => (c?.recipe?.writes || []).some((w) => w.key === TRACKER_WRITE)).map((c) => c.id))

