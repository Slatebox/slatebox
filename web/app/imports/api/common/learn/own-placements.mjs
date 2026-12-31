// A learner's placements in an open attempt (check-taking.mjs), kept in this browser from the move until the server has them:
// for that person, slate and board alone, for a week at most. They go with the person's other words at a Sign out, a class
// card's change and a deleted account (clear-browser-storage.mjs). Ids of chips and columns, never what a question says.
// Pure data over a Storage, no page (scripts/quiz-answers-kept.test.mjs).
import { ANSWERS_PREFIX, mayKeepWords } from '../clear-browser-storage.mjs'
import { checkQuestions } from './check-taking.mjs'

export const PLACEMENTS_KEPT_MS = 7 * 24 * 60 * 60 * 1000
/** Said once when a kept answer has no attempt, question or column to go to any more, or the server refuses it. */
export const NOT_SAVED = 'An answer you gave last time could not be saved, so check your answers before you submit.'

/** The same where the quiz itself cannot be opened any more. */
export const NOT_SAVED_GONE = 'An answer you gave there last time could not be saved.'

const isRecord = (kept) => Boolean(kept) && typeof kept.attemptId === 'string' && Array.isArray(kept.placements) && Array.isArray(kept.before) && kept.before.every(Array.isArray) && Number.isFinite(kept.at)

/** What this page (`page`, a name of its own) keeps of this person's answers on one board. */
export function ownPlacements({ storage, userId, shareId, boardId, page, now = Date.now }) {
  const key = `${ANSWERS_PREFIX}${userId}:${shareId}:${boardId}`
  const remove = () => { try { storage?.removeItem(key) } catch { /* storage is blocked */ } }
  const read = () => {
    try {
      const kept = JSON.parse(storage?.getItem(key) ?? 'null')
      return isRecord(kept) && now() - kept.at < PLACEMENTS_KEPT_MS ? kept : null
    } catch { return null }
  }
  return {
    /**
     * { attemptId, before, placements }: the attempt they belong to, what the server may hold of it (its last answer, and
     * the one on its way), and the placements now.
     */
    keep(answers) {
      if (!userId || !mayKeepWords(userId)) return
      try { storage?.setItem(key, JSON.stringify({ ...answers, page, at: now() })) } catch { /* full or blocked: the answer still goes to the server */ }
    },
    /** What an earlier page left, or null. */
    waiting() { const kept = userId ? read() : null; if (!kept) remove(); return kept },
    /** The server has this page's answers. What another tab keeps stays. */
    settled() { if (read()?.page === page) remove() },
    /** These, as `waiting` gave them, are dealt with. What was kept since stays. */
    drop(kept) { const last = read(); if (last?.at === kept.at && last.page === kept.page) remove() },
  }
}

/** The slate is closed to this person: what waits here for its quizzes goes. → whether anything did */
export function dropAnswers({ storage, userId, shareId }) {
  if (!userId) return false
  const own = `${ANSWERS_PREFIX}${userId}:${shareId}:`
  try {
    const keys = Array.from({ length: storage.length }, (_, i) => storage.key(i)).filter((key) => key?.startsWith(own))
    keys.forEach((key) => storage.removeItem(key))
    return keys.length > 0
  } catch { return false }
}

// one question's chips as they lie in each column, whatever the numbers of their places
function lying(placements, chips) {
  const own = (placements ?? []).filter((item) => chips.has(item?.cardId))
  return JSON.stringify([...own].sort((a, b) => (a.laneId < b.laneId ? -1 : a.laneId > b.laneId ? 1 : (a.index ?? 0) - (b.index ?? 0))).map((item) => [item.laneId, item.cardId]))
}

/**
 * Kept answers laid on their attempt as the server has it now, question by question: { placements, lost }. A question the
 * learner answered here counts, unless it was answered anew somewhere else since (that one stays) or the board no longer has
 * its chips or columns: `lost` then. With `closed` (an attempt already submitted) nothing is laid; `lost` says whether an
 * answer is not in it.
 */
export function laidOn(kept, placements, board, { closed = false } = {}) {
  const known = new Set()
  let out = placements ?? [], lost = false
  for (const question of checkQuestions(board) ?? []) {
    const chips = new Set(question.cards), lanes = new Set(question.lanes)
    question.cards.forEach((card) => known.add(card))
    const mine = lying(kept.placements, chips), there = lying(out, chips)
    if (mine === there) continue
    if (closed || !kept.before.some((before) => lying(before, chips) === there)) { lost ||= mine !== lying(kept.before[0], chips); continue }
    const own = kept.placements.filter((item) => chips.has(item?.cardId))
    if (own.every((item) => lanes.has(item.laneId))) out = [...out.filter((item) => !chips.has(item.cardId)), ...own]
    else lost = true
  }
  const gone = (list) => JSON.stringify((list ?? []).filter((item) => !known.has(item?.cardId)))
  return { placements: out, lost: lost || gone(kept.placements) !== gone(kept.before[0]) }
}
