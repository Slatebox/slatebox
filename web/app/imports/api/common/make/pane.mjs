// "What should we make?" in Ask Slatebox: what a pick there does (a board comes from the library, anything else asks its one
// question first), and the words the answer goes out as. Pure.
import { makeMessage } from './message.mjs'
import { hasStarters } from './kinds.mjs'
import { makeOf } from './list.mjs'
import { toAsk, readMake } from './read.mjs'
import { lookAsk, lookFor } from './ready-look.mjs'

// a working board on the slate that is open: the library's own, previewed and then kept, as its card there does
export const BOARD_ENTRY = Object.freeze({ ship: 'launch-plan', week: 'team-board', lookback: 'retro', deals: 'sales-pipeline', money: 'budget', plan: 'now-next-later', golive: 'customer-go-live', feedback: 'sort-evidence', decision: 'pros-cons' })

/** A pick as the conversation asks it: { id, label (what the person said), question, placeholder, need?, first? }. */
export const paneGoal = (row, { said = '', missing = null } = {}) => ({ id: row.id, make: true, label: said || row.label, question: missing?.question ?? row.ask, placeholder: row.hint, need: missing?.need ?? (row.needs.includes('day') ? 'day' : null), first: said || null })
/** What to ask before these words are sent, or null when there is enough to begin. on: whether designs are on. tag: the choice pressed with them. */
export function firstAsk(text, { on = false, tag = null } = {}) {
  // ("show me your newsletters" asks to look, not to make one)
  if (lookAsk(text)) return null
  const read = readMake(text, { tag }), row = makeOf(read.kinds[0])
  if (!on || !row || !['design', 'topic'].includes(row.opens)) return null
  const missing = toAsk(row, read)
  return missing ? { ...paneGoal(row, { said: String(text).trim(), missing }), asked: true } : null
}
// what is said instead of an answer
const NOT_YET = /^(?:(?:i |we )?(?:have |there['’]?s |there is )?(?:no|not a?) (?:date|day|idea|time)(?: (?:yet|set|fixed|for now))?|not (?:yet|sure|decided|known)(?: yet)?|(?:i |we )?(?:don['’]?t|do not) know(?: (?:yet|when|the (?:date|day)))*|tbd|tba|to be (?:decided|announced)|undecided|later|skip(?: (?:it|this|that))?|go on(?: without(?: (?:it|a date))?)?|no|none|nothing(?: yet)?|(?:just |please )?(?:make it|start|go ahead)(?: up)?(?: (?:with|from|as) samples?)?|surprise me|you (?:choose|decide|pick)|anything|whatever|\?+)[.! ]*$/i
const SHOW = /^(?:just |please )?(?:show (?:me )?(?:(?:some|the|a few|your|all)(?: the)? )?(?:designs?|examples?|templates?|ideas|what you have)(?: first)?|(?:designs|examples)(?: first)?)[.! ]*$/i
const STOP = /^(?:cancel|never ?mind|stop|forget (?:it|this|that)|something else|pick something else|go back|back)[.! ]*$/i
/**
 * What an answer leads to: { ask: the goal to ask next } once at most, { send: the words }, or { stop: true } when they changed
 * their mind. "No date yet" goes on without one; "Show me designs first" waits beside the designs, with the question still open.
 */
export function paneNext(goal, text) {
  const row = makeOf(goal.id), words = String(text ?? '').trim()
  if (STOP.test(words)) return { stop: true }
  // (they would rather look through some first: the finished pages of what they named, with this question still open)
  if (lookAsk(words)) return { look: words }
  if (SHOW.test(words)) return { ask: { ...goal, question: hasStarters(row.id) || lookFor(row.id) ? `Here they are. Pick one, or tell me: ${goal.question.charAt(0).toLowerCase()}${goal.question.slice(1)}` : goal.question, showing: true } }
  // (with nobody and nothing named yet, that is asked once before it goes on)
  if (goal.first && goal.need === 'who' && NOT_YET.test(words)) return { ask: { ...goal, need: null, question: 'That can wait. What is it for, and whose is it?' } }
  if (goal.first && NOT_YET.test(words)) return { send: paneMessage(goal, '') }
  // (the day can wait, and is not asked for again)
  if (!goal.first && NOT_YET.test(words)) {
    if (goal.need === 'day') return { ask: { ...goal, need: null, asked: true, question: 'That can wait. What is it for, and whose is it?' } }
    // (put off twice: the finished designs instead of the same question, and after those the box is theirs again)
    return (hasStarters(row.id) || lookFor(row.id)) && !goal.showing ? { ask: { ...goal, question: 'Here are some to pick from. Or tell me what it is for, any time.', showing: true } } : { stop: true }
  }
  const said = [goal.first, words].filter(Boolean).join('. ')
  const missing = goal.asked ? null : toAsk(row, readMake(said, { tag: row.id }))
  return missing ? { ask: { ...paneGoal(row, { said, missing }), asked: true } } : { send: paneMessage(goal, text) }
}
/** Whether words say no more than what is to be made ("make a presentation, please"). */
export const onlyNames = (row, first) => !String(first).toLowerCase().replace(new RegExp(`(?<!\\p{L})(?:${[...row.words, row.label.toLowerCase()].sort((a, b) => b.length - a.length).join('|')})(?!\\p{L})`, 'gu'), ' ')
  .replace(/(?<!\p{L})(?:please|make|create|build|write|design|draw|start|do|need|want|would|like|give|help|with|for|a|an|the|new|some|i|we|me|us|to|can|could|you)(?!\p{L})/gu, ' ').replace(/[^\p{L}\p{N}]/gu, '')
/** The answer, with what was said before it. */
export function paneMessage(goal, text) {
  const row = makeOf(goal.id), words = String(text ?? '').trim()
  if (!goal.first || (row?.opens === 'topic' && words && onlyNames(row, goal.first))) return makeMessage(row, words || goal.first)
  return makeMessage(row, words ? `${goal.first.replace(/[.\s]+$/, '')}. ${words}` : goal.first)
}
