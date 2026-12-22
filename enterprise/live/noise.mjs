// Copyright (c) 2026 Slatebox LLC. Licensed under the Slatebox Enterprise License (enterprise/LICENSE).
// Not MIT: see enterprise/README.md.
//
// What the agent leaves out, before and after the fold:
//   before  small talk, fillers and greetings never reach the model (a line that is only "hi all",
//           "can you hear me", "um, okay" or "how was your weekend" is dropped);
//   after   a row's text is a paraphrase of at most 8 words (longer is cut at the 8th word), and a
//           row that reproduces 6 or more consecutive words of what was said in the window is
//           refused: the agent never quotes anyone. A row keeps only the fields the ledger knows
//           (ROW_FIELDS); there is no field for a feeling, a mood, a tone or a sentiment, and none
//           is ever kept, whatever an answer holds.
// Pure.
import { DECISION_STATUSES, ROW_KINDS } from './requests.mjs'

export const NOISE_LIMITS = Object.freeze({ words: 8, verbatim: 6 })
// what an answer's row may carry; nothing else is read
export const ROW_FIELDS = Object.freeze(['key', 'kind', 'text', 'topic', 'speaker', 'owner', 'due', 'status'])
// names of fields that would read people rather than what they said: never kept anywhere
export const SENTIMENT_WORDS = Object.freeze(['sentiment', 'emotion', 'mood', 'tone', 'feeling', 'affect', 'attitude'])
const SENTIMENT_KEY = new RegExp(SENTIMENT_WORDS.join('|'), 'i')

/** Lowercase words (letters, digits and apostrophes inside words), for comparing what was said. */
export const wordsOf = (text) => String(text ?? '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[\u2019\u2018]/g, "'").replace(/[^a-z0-9']+/g, ' ').replace(/(^|\s)'+|(?<!')'+(?=\s|$)/g, ' ').trim().split(/\s+/).filter(Boolean)

// Words that carry nothing on their own in a call.
const FILLERS = new Set([
  'um', 'umm', 'uh', 'uhh', 'er', 'erm', 'ah', 'eh', 'hmm', 'hm', 'mm', 'mhm', 'mmhmm', 'uhhuh', 'like', 'so', 'well', 'okay', 'ok', 'okey',
  'yeah', 'yep', 'yup', 'yes', 'no', 'nope', 'right', 'sure', 'cool', 'great', 'nice', 'awesome', 'perfect', 'alright', 'oh', 'wow',
  'basically', 'actually', 'literally', 'just', 'anyway', 'anyways', 'totally', 'exactly', 'indeed', 'gotcha', 'got', 'it', 'and', 'but',
  'i', 'mean', 'you', 'know', 'kind', 'of', 'sort', 'thing', 'things', 'stuff', 'hey', 'hi', 'hello', 'hiya', 'thanks', 'thank', 'cheers',
  'everyone', 'everybody', 'all', 'guys', 'folks', 'team', 'there', 'morning', 'afternoon', 'evening', 'good', 'bye', 'goodbye', 'see', 'ya',
  'later', 'soon', 'talk', 'to', 'the', 'a', 'that', 'this', 'is', 'was', 'sounds', 'fine', 'agreed', 'true', 'fair', 'enough', 'me', 'too',
  'so', 'much', 'very', 'lot', 'lots', 'really',
])
// Talk about the call itself, or small talk: a line that is mostly one of these is dropped.
const CALL_TALK = [
  /\bcan (you|everyone|everybody) (hear|see) (me|us|my screen)\b/, /\b(you'?re|you are|i'?m|i am) (on )?mute(d)?\b/, /\bunmute\b/,
  /\b(share|sharing|see) (my|your) screen\b/, /\bcan you see (it|this)\b/, /\b(my|your) (audio|camera|mic|microphone|connection|internet|wifi) (is|was|keeps)\b/,
  /\byou'?re (breaking up|frozen|cutting out)\b/, /\b(let'?s|we can) (wait|give it) (a )?(minute|few minutes|couple (of )?minutes) for\b/,
  /\bwaiting for (others|everyone|people) to join\b/, /\bhow (was|were) (your|the) (weekend|holiday|holidays|vacation|trip|break)\b/,
  /\bhow (are|is) (you|everyone|everybody|it going)\b/, /\bhow'?s (it going|everyone|everybody)\b/, /\b(nice|good|great) to (see|meet) (you|everyone)\b/,
  /\bhappy (monday|tuesday|wednesday|thursday|friday|weekend|holidays|new year)\b/, /\bhow'?s the weather\b/, /\b(talk|speak|catch up|see you)( to| with)?( you)?( all)? (later|soon|tomorrow|next week|on monday)\b/,
  /\bhave a (good|great|nice) (one|day|weekend|evening)\b/, /\bsorry,? (i'?m|i was|for being) late\b/, /\bone (sec|second|moment)\b/,
]

/** Whether a line is small talk, a filler or a greeting, or talk about the call itself. */
export function isSmallTalk(text) {
  const words = wordsOf(text)
  if (!words.length) return true
  const joined = words.join(' ')
  // a line that is only about the call, or a pleasantry, with at most a few words besides
  if (CALL_TALK.some((pattern) => pattern.test(joined))) {
    const left = words.filter((w) => !FILLERS.has(w))
    return left.length <= 6
  }
  // a line of fillers and greetings and at most one other short word
  const meaningful = words.filter((w) => !FILLERS.has(w))
  return meaningful.length === 0 || (meaningful.length === 1 && meaningful[0].length <= 3 && words.length <= 4)
}

/** The window's lines worth reading: small talk, fillers and greetings left out. */
export const meaningfulLines = (lines) => (lines || []).filter((line) => !isSmallTalk(line.text))

/** A paraphrase cut to its first `max` words (8), trimmed of trailing punctuation that dangles. */
export function capWords(text, max = NOISE_LIMITS.words) {
  const words = String(text ?? '').replace(/\s+/g, ' ').trim().split(' ').filter(Boolean)
  if (words.length <= max) return words.join(' ')
  return words.slice(0, max).join(' ').replace(/(?<![,;:\-–—])[,;:\-–—]+$/, '')
}

/**
 * Whether a text reproduces `n` (6) or more consecutive words of what was said: lines are the
 * window's [{ text }] (each line on its own, so two sentences never join into a quote).
 */
export function quotes(text, lines, n = NOISE_LIMITS.verbatim) {
  const said = wordsOf(text)
  if (said.length < n) return false
  const grams = new Set()
  for (const line of lines || []) {
    const words = wordsOf(line.text)
    for (let i = 0; i + n <= words.length; i += 1) grams.add(words.slice(i, i + n).join(' '))
  }
  for (let i = 0; i + n <= said.length; i += 1) if (grams.has(said.slice(i, i + n).join(' '))) return true
  return false
}

/** Whether any key of a value (deeply) names a feeling, a mood, a tone or a sentiment. */
export function hasSentimentKey(value) {
  if (!value || typeof value !== 'object') return false
  if (Array.isArray(value)) return value.some(hasSentimentKey)
  return Object.entries(value).some(([key, inner]) => SENTIMENT_KEY.test(key) || hasSentimentKey(inner))
}

const KEY = /^[a-z0-9][a-z0-9-]{0,39}$/
const DUE = /^\d{4}-\d{2}-\d{2}$/
const line = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max)

/**
 * One row of the model's answer, as the ledger may take it, or { dropped: reason }:
 *   'shape'     not a row (an unknown kind, no text)
 *   'quote'     it reproduces 6 or more consecutive words of the window
 *   'noise'     its text is small talk
 * The text is cut to 8 words; only ROW_FIELDS are kept; a sentiment field is never read.
 * lines: the window's lines (for the quote check); speakers: the window's speaker labels.
 */
export function cleanRow(raw, { lines = [], speakers = [] } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { dropped: 'shape' }
  if (!ROW_KINDS.includes(raw.kind)) return { dropped: 'shape' }
  const text = capWords(line(raw.text, 200))
  if (!text) return { dropped: 'shape' }
  if (quotes(text, lines)) return { dropped: 'quote' }
  if (isSmallTalk(text)) return { dropped: 'noise' }
  const out = { kind: raw.kind, text }
  if (typeof raw.key === 'string' && KEY.test(raw.key)) out.key = raw.key
  if (typeof raw.topic === 'string' && KEY.test(raw.topic) && raw.kind !== 'topic') out.topic = raw.topic
  const speaker = line(raw.speaker, 80)
  // only a speaker the window heard: the model never names someone who did not speak
  if (speaker && speakers.includes(speaker)) out.speaker = speaker
  else if (speakers.length === 1) out.speaker = speakers[0]
  if (raw.kind === 'decision' && DECISION_STATUSES.includes(raw.status)) out.status = raw.status
  if (raw.kind === 'action') {
    const owner = line(raw.owner, 80)
    if (owner && /\p{L}/u.test(owner)) out.owner = capWords(owner, 4)
    if (typeof raw.due === 'string' && DUE.test(raw.due) && !Number.isNaN(Date.parse(raw.due + 'T00:00:00Z'))) out.due = raw.due
  }
  return out
}
