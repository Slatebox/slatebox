// Questions from the room (Q&A) and their upvotes. Pure.
//
//   text       plain words (no markup, no control characters), at most 280 characters, and nothing on the
//              blocklist. A refusal is a sentence the phone shows.
//   status     pending (only the host sees it) → shown (the room sees it) → answered; any → hidden. Moderated
//              rooms (the default for Q&A) and classroom mode start every question as pending; an unmoderated
//              room starts it as shown, unless it trips the blocklist.
//   upvotes    one per seat per question, only on a shown question. Stored as one record per (question, seat)
//              keyed by upvoteId, so a second upvote from the same seat is the same record.
import { createHash } from 'node:crypto'
import { plainWords } from '../private-ideas.mjs'

export const QUESTION_MAX = 280
export const QUESTION_STATUSES = Object.freeze(['pending', 'shown', 'answered', 'hidden'])
const MOVES = Object.freeze({
  pending: Object.freeze(['shown', 'hidden']),
  shown: Object.freeze(['answered', 'hidden']),
  answered: Object.freeze(['shown', 'hidden']),
  hidden: Object.freeze(['shown']),
})

// A short built-in list of words never shown to a room without the host's say. Operators add their own
// (settings.rooms.blocklist). Matched as whole words after folding case, accents and common letter swaps.
export const DEFAULT_BLOCKLIST = Object.freeze([
  'fuck', 'fucking', 'fucker', 'motherfucker', 'shit', 'bullshit', 'cunt', 'bitch', 'bastard', 'asshole', 'dick',
  'cock', 'pussy', 'whore', 'slut', 'fag', 'faggot', 'nigger', 'nigga', 'retard', 'kys',
])
const SWAPS = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' }

/** Text folded for matching: lower case, no accents, digits and symbols swapped back to letters. */
export function foldForMatch(text) {
  return String(text ?? '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[0-9@$!]/g, (ch) => SWAPS[ch] ?? ch)
}

/** Whether text holds a blocked word (whole words, also with letters spaced out like f.u.c.k). */
export function hasBlockedWord(text, extra = []) {
  const words = new Set([...DEFAULT_BLOCKLIST, ...extra.map((w) => foldForMatch(w).trim()).filter(Boolean)])
  const folded = foldForMatch(text)
  const tokens = folded.split(/[^a-z]+/).filter(Boolean)
  if (tokens.some((token) => words.has(token))) return true
  // Single letters run together ("f u c k", "f.u.c.k") read as one word.
  const runs = folded.match(/(?:\b[a-z]\b[^a-z]*){3,}/g) || []
  return runs.some((run) => words.has(run.replace(/[^a-z]/g, '')))
}

/** A question as typed → { ok: true, text } or { ok: false, error }. */
export function cleanQuestion(text, { blocklist = [] } = {}) {
  const words = plainWords(text, QUESTION_MAX * 4)
  if (!words) return { ok: false, error: 'Type a question first.' }
  if (words.length > QUESTION_MAX) return { ok: false, error: `Questions can be up to ${QUESTION_MAX} characters.` }
  if (hasBlockedWord(words, blocklist)) return { ok: false, error: 'Please ask that another way.' }
  return { ok: true, text: words }
}

/** Where a new question starts: pending when the room is moderated or in classroom mode, otherwise shown. */
export const initialQuestionStatus = ({ moderated = true, classroom = false } = {}) => (moderated || classroom ? 'pending' : 'shown')

/** Whether the host may move a question from one status to another. */
export const canMoveQuestion = (from, to) => Boolean(MOVES[from]?.includes(to))

/** Whether the room (phones and the big screen) sees a question. */
export const questionVisible = (question) => question?.status === 'shown' || question?.status === 'answered'

/** The one upvote record a seat may hold on a question: a stable id, so a second upvote is the same record. */
export const upvoteId = (roomId, questionId, seatId) => createHash('sha256').update(`${roomId}\n${questionId}\n${seatId}`).digest('base64url').slice(0, 24)

/**
 * A seat's upvote on a question → { ok, delta, error }. voted: whether this seat already holds the upvote.
 * want: true to upvote, false to take it back. delta is what the question's count moves by (0, 1 or -1).
 */
export function upvoteChange(question, { voted, want }) {
  if (!questionVisible(question)) return { ok: false, delta: 0, error: 'That question is not open for votes.' }
  if (want === Boolean(voted)) return { ok: true, delta: 0 }
  return { ok: true, delta: want ? 1 : -1 }
}

/** The order the room sees questions in: unanswered first, most upvotes first, then oldest first. */
export function orderQuestions(questions) {
  return [...(questions || [])].filter(questionVisible).sort((a, b) =>
    (a.status === 'answered') - (b.status === 'answered') || (b.upvotes || 0) - (a.upvotes || 0) || (a.createdAt || 0) - (b.createdAt || 0))
}
