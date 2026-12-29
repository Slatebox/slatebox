// Join by phone on the presenter's screen, the rules the room chrome (RoomChrome.jsx) follows. Pure, so
// scripts/rooms-presenter.test.mjs reads them without a browser.
import { REACTIONS } from '../../../api/common/rooms/reactions.mjs'
import { askOf, roundId } from '../../../api/common/rooms/activity.mjs'
import { stepHolding } from '../../../api/common/rooms/layout.mjs'

/**
 * Where the badge's corner stack rests (its CSS bottom). The canvas's bottom-left corner already has an owner: Undo/Redo
 * and who's here, and above them the corner dock (Listen to a call, the Listening bar, Action items, the recipe row:
 * CanvasCornerDock), which says how much of the canvas's foot it covers in --sb-corner-reserve. Off a presentation the
 * badge rests above all of it (2026-12-06: at 16px it sat over Undo/Redo and who's here, and the Listening bar and
 * Live's notes ran into it). Presenting, the full-screen frame covers the corner, and the badge rests above the presenter's
 * bar (bar: how much of the window's foot it takes): over the bar it hid the title, and in a narrow window Play and Next.
 */
export function badgeBottom(presenting, bar = 0) {
  return presenting ? `${Math.max(16, Math.ceil(bar) + 8)}px` : 'calc(var(--sb-canvas-bottom, 0px) + var(--sb-corner-reserve, 67px) + 8px)'
}
/** Whether it steps aside: More and the bar's other windows open right above the bar, as wide as a narrow window, and it lies over them. */
export const badgeAway = (presenting, narrow, windowOpen) => Boolean(presenting && narrow && windowOpen)

/** What the badge's stack takes from the window's foot while it rests there (presenting): its top, plus a gap. */
export const ROOM_BADGE_RISE_VAR = '--sb-room-badge-rise'
export const badgeRise = (presenting, height, bar = 0) => (presenting && Number.isFinite(height) && height > 0 ? Math.ceil(Math.max(16, bar + 8) + height + 8) : 0)

/** The badge's words: the code people type and how many are in. */
export function badgeText(code, seats) {
  const n = Number.isInteger(seats) && seats > 0 ? seats : 0
  return `${code || '…'} · ${n === 1 ? '1 person' : `${n} people`}`
}

/**
 * The step of the deck being played that shows an ask: the step framing its question card or results area (the
 * fewest notes wins, so a segment over an overview), else the step it was asked on. A poll asked before the slate had
 * a presentation was asked on step 0, wherever the deck made later put it. `steps`: the viewpoints played.
 */
export const stepOfAsk = (ask, steps) =>
  (Array.isArray(steps) && steps.length ? stepHolding({ viewpoints: steps }, [ask?.noteIds?.card, ask?.noteIds?.results], ask?.stepIndex ?? 0) : ask?.stepIndex ?? 0)

/** The ask on the step the presenter shows (a deck's viewpoint index, in `steps` when given), or null. */
export const askForStep = (asks, view, steps = null) =>
  (Number.isInteger(view) && view >= 0 ? (asks || []).find((ask) => stepOfAsk(ask, steps) === view) || null : null)

/**
 * The ask the room panel offers to open: while presenting, the one on the step shown (askForStep); otherwise the
 * slate's first (a slate with no presentation keeps its questions beside its notes, on step 0). Null when none.
 */
export function askInPanel(asks, view, steps = null) {
  if (Number.isInteger(view) && view >= 0) return askForStep(asks, view, steps)
  return [...(asks || [])].sort((a, b) => (a.stepIndex ?? 0) - (b.stepIndex ?? 0))[0] || null
}

/**
 * Every ask the room panel lists: while presenting, all the step shown frames (two polls framed together are both
 * there), in the order they were asked; otherwise all of the slate's, by step. [] when none.
 */
export function asksInPanel(asks, view, steps = null) {
  if (Number.isInteger(view) && view >= 0) return (asks || []).filter((ask) => stepOfAsk(ask, steps) === view)
  return [...(asks || [])].sort((a, b) => (a.stepIndex ?? 0) - (b.stepIndex ?? 0))
}

/** Whether what the room has open (or had last) is this question, whichever round of it. */
export const isAskOf = (activity, ask) => Boolean(activity) && askOf(activity) === ask?.askId

/** How a question stands in the room: new (never asked, or nobody answered), open, closed (answers in, not shown yet) or revealed. */
export function askState(room, ask) {
  const known = room?.lastRound?.[ask?.askId]
  if (isAskOf(room?.activity, ask)) return known === 'empty' && room.activity.status === 'closed' ? 'new' : room.activity.status
  if (known === 'empty') return 'new'
  if (known) return known
  return room?.asked?.[ask?.askId] ? 'closed' : 'new'
}

/** The id of the question's last round here: opening it by this id goes on with that round, never a new one. */
export const lastRoundOf = (room, ask) => (isAskOf(room?.activity, ask) ? room.activity.id : roundId(ask.askId, room?.asked?.[ask.askId] || 1))

/**
 * What the panel offers for a question: [{ words, input }], the first one the harmless one. Answers that came in and are not shown
 * yet are never given up by a press nobody meant: a step too far and back, and Take more answers goes on with the same poll.
 */
export function pressesFor(room, ask) {
  // the next round by its id: that is asking for a new one (server/rooms/core.mjs roundToOpen)
  const next = (room?.asked?.[ask.askId] || 1) + 1
  const again = { words: 'Ask again', input: { askId: ask.askId, activityId: roundId(ask.askId, next) } }
  return {
    new: [{ words: 'Open', input: { askId: ask.askId } }],
    open: [],
    closed: [{ words: 'Take more answers', input: { askId: ask.askId, activityId: lastRoundOf(room, ask) } }, again],
    revealed: [again],
  }[askState(room, ask)] ?? []
}

/** Whether arriving at a step opens its question: the room is live, and nobody has answered it yet (answered, the panel offers what next). */
export function opensOnArrival(room, ask) {
  if (!room || !ask || !['open', 'locked'].includes(room.status)) return false
  return !isAskOf(room.activity, ask) && askState(room, ask) === 'new'
}

/**
 * One arrival at a step opens its question at most once. had: what the last call gave back ({ view, done, last }; last: the
 * question this screen opened by itself last). → { had, open }. While the room has not yet told that the next question took the
 * place of this one (back again within a moment), it waits for the room; somebody else's question that comes then is left alone.
 */
export function arrivalAt(had, { view, ask, room }) {
  const now = { view, done: had?.view === view && had.done === true, last: had?.last ?? null }
  if (now.done || !ask || !room) return { had: now, open: false }
  const waits = isAskOf(room.activity, ask) && now.last !== null && now.last !== ask.askId
  const others = had?.view === view && had.waited === true && !isAskOf(room.activity, { askId: now.last })
  const open = !others && opensOnArrival(room, ask)
  return { had: { view, done: !waits, last: open ? ask.askId : now.last, ...(waits && { waited: true }) }, open }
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
  return { responders, status, text: `${activity.round > 1 ? 'Asked again · ' : ''}${responders === 1 ? '1 answer' : `${responders} answers`} · ${status}` }
}

/** What the panel says above the questions ('' when there are some): in a class typed questions are off unless its teacher turned them on. */
export function questionsLine(room, queue) {
  const { freeText, identity } = room?.settings || {}
  if (room?.classroom === true && freeText !== true) return `In a class's session, typed questions are off${identity === 'nickname' ? ' and names are made up' : ''}.`
  return queue.length ? '' : 'No questions yet.'
}

/** The question queue, waiting ones first, then the most upvoted. */
export function questionQueue(questions) {
  const rank = { pending: 0, shown: 1, answered: 2 }
  return [...(questions || [])]
    .filter((q) => q && q.status in rank)
    .sort((a, b) => rank[a.status] - rank[b.status] || (b.votes || 0) - (a.votes || 0) || (a.at || 0) - (b.at || 0))
}

/**
 * A phone's answer arriving at the open question: `seen` is what this screen saw last ({ activityId, responders }).
 * → { seen, noteId }: the question's note to pulse when more people answered the same open question since (never on
 * the first look, nor when a new question opens), else null.
 */
export function answerArrived(seen, room, tally, asks) {
  const activity = room?.activity
  const now = { activityId: activity?.id ?? null, responders: Number(tally?.counts?.responders) || 0 }
  if (!activity?.id || activity.status !== 'open' || seen?.activityId !== activity.id || now.responders <= seen.responders) return { seen: now, noteId: null }
  const ask = (asks || []).find((each) => isAskOf(activity, each))
  // an ask's notes (api/common/rooms/layout.mjs askNoteIds): its question card, and the results area under it
  return { seen: now, noteId: ask?.noteIds?.card ?? ask?.noteIds?.results ?? null }
}
