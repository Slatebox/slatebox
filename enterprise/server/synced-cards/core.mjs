// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// Synced work cards, the pure part: a card on any board bound to a Linear issue, kept in step both
// ways. Nothing here reads a database or the network (service.mjs does), so every rule below is
// tested on its own (scripts/synced-cards.test.mjs).
//
//   statuses    each lane of the board maps to one of the issue team's workflow states: a state
//               named like the lane ("In review" ↔ "In Review", "Review" ↔ "In Review"), else the first state (by position)
//               of the kind the lane's name says ("Doing" → started, "Done" → completed), else none.
//               A person (or agent) may name a lane's state outright (sync_cards statuses).
//   allowed     a bound card may go only to lanes that map to a state of its team: the board's own
//               rules refuse any other drag (the engine's set_card_lanes: "This card can't go in
//               Parking lot"). A person who moves it anyway sees it go back to its issue's lane.
//               Linear's own moves land past the board's other rules (a full Doing, one column at a
//               time) with the engine's "moved anyway" mark: Linear is where the work is tracked.
//   decide      one bound card against its issue, since the last sync:
//                 neither moved                → unchanged (a new title is still taken: rename)
//                 only Linear moved             → pull: the card goes to the lane of the new state
//                 only the card moved           → push: the issue goes to the lane's state
//                 both moved                    → conflict: the later change wins (last writer wins:
//                                                 the card's move time from the board's move log,
//                                                 the issue's updatedAt from Linear); an entry in the
//                                                 activity log says which side won
//                 the card is in a lane with no state (an old binding, a lane renamed since)
//                                               → refused: the card goes back to its issue's lane
//                 the card left the board       → gone: the binding ends (the issue is untouched)
//                 the issue is gone or hidden   → missing: the card stays, the binding waits
export const SYNC_LIMITS = Object.freeze({ cardsPerBoard: 24, bindingsPerSlate: 96, titleChars: 60, labelChars: 80 })

const IDENTIFIER = /^[A-Z][A-Z0-9]{0,9}-[0-9]{1,7}$/
const LINEAR_ISSUE_URL = /^https:\/\/linear\.app\/[a-z0-9-]{1,64}\/issue\/([A-Za-z][A-Za-z0-9]{0,9}-[0-9]{1,7})(?:[/?#].*)?$/

/** An issue a person names: "ENG-212", "eng-212" or its Linear link. → 'ENG-212' | null */
export function parseIssueRef(ref) {
  const text = String(ref ?? '').trim()
  const fromUrl = LINEAR_ISSUE_URL.exec(text)
  const id = (fromUrl ? fromUrl[1] : text).toUpperCase()
  return IDENTIFIER.test(id) ? id : null
}

// The kind of Linear state a lane's name says, in the words boards use.
const KIND_WORDS = Object.freeze({
  backlog: ['backlog', 'ideas', 'icebox', 'later', 'someday', 'triage', 'inbox'],
  unstarted: ['to do', 'todo', 'to-do', 'next', 'up next', 'ready', 'planned', 'not started', 'queued', 'open'],
  started: ['in progress', 'doing', 'now', 'started', 'in review', 'review', 'working on', 'wip', 'active', 'blocked', 'testing', 'qa'],
  completed: ['done', 'shipped', 'complete', 'completed', 'released', 'finished', 'closed', 'merged'],
  canceled: ['canceled', 'cancelled', 'won\'t do', 'wont do', 'dropped', 'not doing', 'duplicate'],
})
const squash = (text) => String(text ?? '').toLowerCase().replace(/[’']/g, '\'').replace(/[^a-z0-9' -]+/g, ' ').replace(/\s+/g, ' ').trim()

/** The kind of state a lane's name says ('started' for "Doing"), or null. */
export function laneKind(label) {
  const name = squash(label)
  if (!name) return null
  for (const [kind, words] of Object.entries(KIND_WORDS)) if (words.includes(name)) return kind
  for (const [kind, words] of Object.entries(KIND_WORDS)) if (words.some((w) => w.length > 3 && name.includes(w))) return kind
  return null
}

const byPosition = (a, b) => (a.position ?? 0) - (b.position ?? 0)

/**
 * Each lane's state for one team: Map<laneId, { id, name, type }>. states: the team's workflow states
 * ({ id, name, type, position }). chosen: { laneId: stateName } a person named (wins over the rest).
 */
export function laneStatuses(lanes, states, chosen = {}) {
  const out = new Map()
  const list = [...(states || [])].sort(byPosition)
  for (const lane of lanes || []) {
    const named = chosen?.[lane.id]
    const label = squash(lane.label)
    const pick = (named && list.find((s) => squash(s.name) === squash(named)))
      || list.find((s) => squash(s.name) === label)
      // "Review" is Linear's "In Review": one name inside the other (four letters or more)
      || (label.length >= 4 && list.find((s) => squash(s.name).length >= 4 && (squash(s.name).includes(label) || label.includes(squash(s.name)))))
      || ((kind) => kind && list.find((s) => s.type === kind))(laneKind(lane.label))
    if (pick) out.set(lane.id, { id: pick.id, name: pick.name, type: pick.type })
  }
  return out
}

/** The lane an issue's state belongs in: the lane mapped to that very state, else to its kind, else null. */
export function laneForState(statuses, state) {
  if (!state) return null
  for (const [laneId, s] of statuses) if (s.id === state.id) return laneId
  for (const [laneId, s] of statuses) if (s.type === state.type) return laneId
  return null
}

/** The lanes a bound card may go to (those with a state), in board order. */
export const allowedLanes = (lanes, statuses) => (lanes || []).map((l) => l.id).filter((id) => statuses.has(id))

/** A bound card's words: "ENG-212 Fix refunds". */
export const cardLabel = (issue) => `${issue.identifier} ${String(issue.title || '').replace(/\s+/g, ' ').trim()}`.slice(0, SYNC_LIMITS.labelChars).trim()

const at = (value) => {
  if (value === null || value === undefined || value === '') return null
  const t = value instanceof Date ? value.getTime() : typeof value === 'string' ? Date.parse(value) : Number(value)
  return Number.isFinite(t) ? t : null
}

/**
 * One bound card against its issue. → { outcome, laneId?, stateId?, label?, conflict?, winner? }
 *   binding   { laneId, stateId, title } as of the last sync
 *   card      the card on the board now ({ id, laneId, label }), or null when it left the board
 *   issue     the issue in Linear now ({ id, identifier, title, updatedAt, state }), or null
 *   statuses  laneStatuses(...) for the issue's team
 *   cardMovedAt  when the card last moved (the board's move log), or null when unknown
 *   now       the time of this sync (an unknown card move counts as now: seen now, made now)
 */
export function decide({ binding, card, issue, statuses, cardMovedAt = null, now = Date.now() }) {
  if (!card) return { outcome: 'gone' }
  if (!issue) return { outcome: 'missing' }
  const label = cardLabel(issue)
  const rename = label !== card.label && issue.title !== binding.title ? { label } : {}
  const issueLane = laneForState(statuses, issue.state)
  const cardMoved = card.laneId !== binding.laneId
  const issueMoved = issue.state?.id !== binding.stateId
  const laneState = statuses.get(card.laneId) || null
  if (cardMoved && !laneState) return { outcome: 'refused', laneId: issueLane, ...rename }
  if (!cardMoved && !issueMoved) return { outcome: 'unchanged', ...rename }
  if (cardMoved && issueMoved) {
    // Both sides moved since the last sync: the later change wins.
    const cardAt = at(cardMovedAt) ?? now
    const issueAt = at(issue.updatedAt) ?? 0
    if (laneState.id === issue.state.id) return { outcome: 'unchanged', conflict: false, ...rename }
    if (cardAt > issueAt) return { outcome: 'push', stateId: laneState.id, stateName: laneState.name, conflict: true, winner: 'card', ...rename }
    return issueLane ? { outcome: 'pull', laneId: issueLane, conflict: true, winner: 'tracker', ...rename } : { outcome: 'unchanged', conflict: true, winner: 'tracker', ...rename }
  }
  if (issueMoved) return issueLane && issueLane !== card.laneId ? { outcome: 'pull', laneId: issueLane, ...rename } : { outcome: 'unchanged', ...rename }
  // only the card moved: to a lane whose state is the issue's already, nothing to send
  if (laneState.id === issue.state.id) return { outcome: 'unchanged', ...rename }
  return { outcome: 'push', stateId: laneState.id, stateName: laneState.name, ...rename }
}

/** When each card last moved, from the board's move log ({ at, moves: [{ card, to }] }, oldest first). */
export function lastMoves(entries) {
  const out = new Map()
  for (const { at: when, moves } of entries || []) for (const move of moves || []) if (move?.card) out.set(move.card, when)
  return out
}
