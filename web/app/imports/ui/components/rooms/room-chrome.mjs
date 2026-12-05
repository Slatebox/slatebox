// Join by phone on the presenter's screen, the rules the room chrome (RoomChrome.jsx) follows. Pure, so
// scripts/rooms-presenter.test.mjs reads them without a browser.
import { REACTIONS } from '../../../api/common/rooms/reactions.mjs'

/** The badge's words: the code people type and how many are in. */
export function badgeText(code, seats) {
  const n = Number.isInteger(seats) && seats > 0 ? seats : 0
  return `${code || '…'} · ${n === 1 ? '1 person' : `${n} people`}`
}

/** The ask on the step the presenter shows (a deck's viewpoint index), or null. */
export const askForStep = (asks, view) => (Number.isInteger(view) && view >= 0 ? (asks || []).find((ask) => ask.stepIndex === view) || null : null)

/**
 * The ask the room panel offers to open: while presenting, the one on the step shown (askForStep); otherwise the
 * slate's first (a slate with no presentation keeps its questions beside its notes, on step 0). Null when none.
 */
export function askInPanel(asks, view) {
  if (Number.isInteger(view) && view >= 0) return askForStep(asks, view)
  return [...(asks || [])].sort((a, b) => (a.stepIndex ?? 0) - (b.stepIndex ?? 0))[0] || null
}

/**
 * Whether arriving at a step opens its ask: the room is live, the step asks the room something, and that is not
 * already what the room has open (or has revealed: arriving again does not ask again).
 */
export function opensOnArrival(room, ask) {
  if (!room || !ask || !['open', 'locked'].includes(room.status)) return false
  const { activity } = room
  return !activity || activity.id !== ask.askId
}

/** Reactions to float: the counts of a new bucket, as one entry per reaction to draw (at most `max`). */
export function floatsFor(counts, { max = 24 } = {}) {
  return REACTIONS.flatMap((reaction) => {
    const n = Math.max(0, Math.min(max, Number(counts?.[reaction.key]) || 0))
    return Array.from({ length: n }, () => ({ key: reaction.key, symbol: reaction.symbol, label: reaction.label }))
  }).slice(0, max)
}

/** Someone as the panel lists them: their nickname, or "Person N" in a room that names no one. */
/**
 * What the room has drawn on the slate: a revealed question's notes (its bars) and the questions list. → { key,
 * noteIds } or null. `key` changes with each new drawing, so the presenter can take a new copy of the slate for a
 * presentation that is running (it plays a copy, made when it started).
 */
export function drawnOnSlate(room) {
  const activity = room?.activity
  const results = activity?.status === 'revealed' && Array.isArray(activity.noteIds) ? activity.noteIds : []
  const listed = room?.questionsDrawn && !room.questionsDrawn.claimAt && Array.isArray(room.questionsDrawn.noteIds) ? room.questionsDrawn.noteIds : []
  if (!results.length && !listed.length) return null
  const key = `${results.length ? `${activity.id}:${activity.revealedAt ?? ''}` : ''}|${listed.length ? room.questionsDrawn.at ?? '' : ''}`
  return { key, noteIds: [...results, ...listed].map(String) }
}

export const personLabel = (person, index) => person?.nickname || `Person ${index + 1}`

/** The live counts the panel shows while answers are open: how many answered, never what. */
export function liveCount(room, tally) {
  const { activity } = room || {}
  if (!activity) return null
  const responders = Number(tally?.counts?.responders) || 0
  const status = { open: 'answering', revealed: 'revealed' }[activity.status] || 'closed'
  return { responders, status, text: `${responders === 1 ? '1 answer' : `${responders} answers`} · ${status}` }
}

/** The question queue, waiting ones first, then the most upvoted. */
export function questionQueue(questions) {
  const rank = { pending: 0, shown: 1, answered: 2 }
  return [...(questions || [])]
    .filter((q) => q && q.status in rank)
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.votes || 0) - (a.votes || 0) || (a.at || 0) - (b.at || 0))
}
