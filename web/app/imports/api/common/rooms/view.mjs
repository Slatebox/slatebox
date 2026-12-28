// The room view: the one small JSON (1-3 KB) every phone and the big screen read. The same bytes for every seat,
// so it is built field by field from what may be public, never by copying a record:
//   step caption, the open activity's publicPart, its status and timer, how many have answered, the results only
//   once revealed, the questions the room may see (most upvoted first, within a 3 KB budget, and how many more
//   there are), the seat count and rev.
// It never carries a key (privatePart), a seat id, a nickname, a user id or the room's code hashes. Pure.
import { plainWords } from '../private-ideas.mjs'
import { ACTIVITY_KINDS } from './activity.mjs'
import { orderQuestions } from './questions.mjs'

export const VIEW_VERSION = 1
export const VIEW_QUESTIONS_MAX = 12
// The view's byte budget: questions are added, most upvoted first, while the whole stays within it.
export const VIEW_BUDGET_BYTES = 3072
export const CAPTION_MAX = 140

const encoder = new TextEncoder()
const byteLength = (value) => encoder.encode(JSON.stringify(value)).length
const seconds = (ms) => Math.max(0, Math.ceil(ms / 1000))

function activityView(activity, tally, kinds, now) {
  if (!activity) return null
  const def = kinds.get(activity.kind)
  if (!def) return null
  const responders = Number.isFinite(tally?.responders) ? tally.responders : 0
  const closesAt = Number.isFinite(activity.closesAt) ? activity.closesAt : null
  return {
    id: activity.id,
    kind: activity.kind,
    ...(activity.round > 1 && { round: activity.round }),
    publicPart: activity.publicPart,
    status: activity.status,
    closesAt,
    secondsLeft: activity.status === 'open' && closesAt !== null ? seconds(closesAt - now) : null,
    responders,
    ...(activity.status === 'revealed' && { results: def.resultRows(tally || def.emptyTally(activity.publicPart), activity.publicPart) }),
  }
}

/**
 * room: { status: open|locked|ended, stepIndex, caption, seatCount, rev }. activity: the open (or last) activity,
 * or null. tally: its tally. questions: the room's questions (only shown and answered ones are included, without
 * who asked). → the public view object.
 */
export function buildRoomView({ room, activity = null, tally = null, questions = [], now = Date.now(), kinds = ACTIVITY_KINDS } = {}) {
  const view = {
    v: VIEW_VERSION,
    rev: Number.isInteger(room?.rev) ? room.rev : 0,
    status: ['open', 'locked', 'ended'].includes(room?.status) ? room.status : 'ended',
    step: { index: Number.isInteger(room?.stepIndex) ? room.stepIndex : 0, caption: plainWords(room?.caption ?? '', CAPTION_MAX) || null },
    seats: Number.isInteger(room?.seatCount) ? room.seatCount : 0,
    activity: activityView(activity, tally, kinds, now),
    questions: [],
    moreQuestions: 0,
  }
  const visible = orderQuestions(questions)
  // Measured with the largest moreQuestions it can take, so the final count never pushes it over the budget.
  view.moreQuestions = visible.length
  let size = byteLength(view)
  for (const q of visible.slice(0, VIEW_QUESTIONS_MAX)) {
    // at: when it was asked (ms), so a phone can list the newest first.
    const entry = { id: String(q.id), text: String(q.text ?? ''), upvotes: q.upvotes || 0, answered: q.status === 'answered', at: Number.isFinite(q.createdAt) ? q.createdAt : 0 }
    const added = byteLength(entry) + 1
    if (size + added > VIEW_BUDGET_BYTES) break
    view.questions.push(entry)
    size += added
  }
  view.moreQuestions = visible.length - view.questions.length
  return view
}

/** The view as the bytes sent (and hashed for ETags). */
export const serializeRoomView = (view) => JSON.stringify(view)
