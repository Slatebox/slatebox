// Room activities: what a phone is asked on a step (a poll, a rating, a pace check). One is open at a time.
//
// An activity is { id, kind, stepIndex, publicPart, privatePart, status, closesAt }:
//   publicPart   what every phone and the big screen see (the question, the options). Checked by its kind.
//   privatePart  what never leaves the server (wave 2: a Learn check's keys). Null for every wave 1 kind; the view
//                (view.mjs) and publicActivity() never copy it.
//   status       open | closed | revealed. Answers stay private until revealed.
//   closesAt     ms timestamp or null (no timer).
//
// A kind is { kind, validatePublic, validateResponse, emptyTally, applyChange, recount, resultRows } (all pure):
//   validatePublic(publicPart)            → { ok: true, value } (cleaned) | { ok: false, error }
//   validateResponse(response, publicPart) → { ok: true, value } | { ok: false, error }
//   emptyTally(publicPart)                → a flat { key: count } map; every key is a number
//   applyChange(old, next, publicPart)    → flat deltas for that change (old or next null: a first answer or a
//                                           withdrawn one), so the store can $inc the tally without a shared CAS
//   recount(responses, publicPart)        → the tally from the responses themselves (on close, and to check)
//   resultRows(tally, publicPart)         → { responders, rows: [{ label, count, percent }], average? }
//
// Kinds are named in a namespace: wave 1 has poll, rating and pulse; wave 2 adds learn.* (server-side keys in
// privatePart, gradeQuiz, the learner 'seat:<roomId>:<seatId>') by registering more kinds, with no schema change.
import { plainWidth } from '../kept-text.mjs'
import { plainWords } from '../private-ideas.mjs'

export const ACTIVITY_STATUSES = Object.freeze(['open', 'closed', 'revealed'])
export const KIND_NAME = /^[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9]*)?$/
export const ACTIVITY_ID = /^[A-Za-z0-9_-]{1,64}$/
export const QUESTION_TEXT_MAX = 200
export const OPTION_TEXT_MAX = 80
export const POLL_OPTIONS = Object.freeze({ min: 2, max: 10 })
export const RATING_SCALE = Object.freeze({ min: 1, max: 5 })
export const PULSE_CHOICES = Object.freeze([
  Object.freeze({ value: 'slow', label: 'Too slow' }),
  Object.freeze({ value: 'right', label: 'Just right' }),
  Object.freeze({ value: 'fast', label: 'Too fast' }),
])
const KIND_PARTS = ['validatePublic', 'validateResponse', 'emptyTally', 'applyChange', 'recount', 'resultRows']

const ok = (value) => ({ ok: true, value })
const no = (error) => ({ ok: false, error })
const isPlainObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const percent = (count, of) => (of > 0 ? Math.round((count / of) * 100) : 0)

/** The Learn learner a seat answers as (wave 2): practice, never mastery. */
export const seatLearner = (roomId, seatId) => `seat:${roomId}:${seatId}`

/** Add deltas to a tally (a copy). */
export function applyDeltas(tally, deltas) {
  const next = { ...tally }
  for (const [key, delta] of Object.entries(deltas || {})) next[key] = (next[key] || 0) + delta
  return next
}

// Shared by every kind: a tally is { responders, <key>: count }; a response counts once per key it names.
function countingKind({ kind, validatePublic, validateResponse, keysOf, emptyKeys, rows }) {
  const emptyTally = (publicPart) => Object.fromEntries([['responders', 0], ...emptyKeys(publicPart).map((key) => [key, 0])])
  function applyChange(old, next, publicPart) {
    const deltas = {}
    const bump = (key, by) => {
      deltas[key] = (deltas[key] || 0) + by
    }
    if (old) for (const key of keysOf(old, publicPart)) bump(key, -1)
    if (next) for (const key of keysOf(next, publicPart)) bump(key, 1)
    bump('responders', (next ? 1 : 0) - (old ? 1 : 0))
    for (const key of Object.keys(deltas)) if (deltas[key] === 0) delete deltas[key]
    return deltas
  }
  function recount(responses, publicPart) {
    let tally = emptyTally(publicPart)
    for (const response of responses || []) if (response) tally = applyDeltas(tally, applyChange(null, response, publicPart))
    return tally
  }
  const resultRows = (tally, publicPart) => {
    const responders = tally?.responders || 0
    return { responders, ...rows(tally || {}, publicPart, responders) }
  }
  return Object.freeze({ kind, validatePublic, validateResponse, emptyTally, applyChange, recount, resultRows })
}

function cleanQuestion(publicPart, fallback) {
  const question = plainWords(publicPart?.question ?? fallback ?? '', QUESTION_TEXT_MAX)
  return question || null
}

export const poll = countingKind({
  kind: 'poll',
  validatePublic(publicPart) {
    if (!isPlainObject(publicPart)) return no('A poll needs a question and options.')
    const question = cleanQuestion(publicPart)
    if (!question) return no('A poll needs a question.')
    if (!Array.isArray(publicPart.options)) return no('A poll needs options.')
    const options = publicPart.options.map((option) => plainWords(option, OPTION_TEXT_MAX))
    if (options.length < POLL_OPTIONS.min || options.length > POLL_OPTIONS.max)
      return no(`A poll has ${POLL_OPTIONS.min} to ${POLL_OPTIONS.max} options.`)
    if (options.some((option) => !option)) return no('Every option needs words.')
    if (new Set(options.map((o) => plainWidth(o).toLowerCase())).size !== options.length) return no('Two options say the same thing.')
    return ok({ question, options, multi: publicPart.multi === true })
  },
  validateResponse(response, publicPart) {
    const choices = response?.choices
    if (!Array.isArray(choices) || !choices.length) return no('Pick an option.')
    if (choices.some((c) => !Number.isInteger(c) || c < 0 || c >= publicPart.options.length)) return no('That option is not in this poll.')
    if (new Set(choices).size !== choices.length) return no('Pick each option once.')
    if (!publicPart.multi && choices.length !== 1) return no('Pick one option.')
    return ok({ choices: [...choices].sort((a, b) => a - b) })
  },
  emptyKeys: (publicPart) => publicPart.options.map((_, i) => `c${i}`),
  keysOf: (response) => response.choices.map((c) => `c${c}`),
  rows: (tally, publicPart, responders) => ({
    rows: publicPart.options.map((label, i) => ({ label, count: tally[`c${i}`] || 0, percent: percent(tally[`c${i}`] || 0, responders) })),
  }),
})

export const rating = countingKind({
  kind: 'rating',
  validatePublic(publicPart) {
    if (!isPlainObject(publicPart)) return no('A rating needs a question.')
    const question = cleanQuestion(publicPart)
    if (!question) return no('A rating needs a question.')
    const low = plainWords(publicPart.low ?? '', 40) || null
    const high = plainWords(publicPart.high ?? '', 40) || null
    return ok({ question, low, high })
  },
  validateResponse(response) {
    const value = response?.value
    if (!Number.isInteger(value) || value < RATING_SCALE.min || value > RATING_SCALE.max)
      return no(`Pick a number from ${RATING_SCALE.min} to ${RATING_SCALE.max}.`)
    return ok({ value })
  },
  emptyKeys: () => [1, 2, 3, 4, 5].map((n) => `r${n}`),
  keysOf: (response) => [`r${response.value}`],
  rows: (tally, _publicPart, responders) => {
    const rows = [1, 2, 3, 4, 5].map((n) => ({ label: String(n), count: tally[`r${n}`] || 0, percent: percent(tally[`r${n}`] || 0, responders) }))
    const sum = rows.reduce((total, row, i) => total + row.count * (i + 1), 0)
    return { rows, average: responders > 0 ? Math.round((sum / responders) * 10) / 10 : null }
  },
})

export const pulse = countingKind({
  kind: 'pulse',
  validatePublic(publicPart) {
    if (publicPart != null && !isPlainObject(publicPart)) return no('A pace check takes only a question.')
    return ok({ question: cleanQuestion(publicPart, 'How is the pace?'), choices: PULSE_CHOICES.map(({ value, label }) => ({ value, label })) })
  },
  validateResponse(response) {
    const value = response?.value
    if (!PULSE_CHOICES.some((choice) => choice.value === value)) return no('Pick too slow, just right or too fast.')
    return ok({ value })
  },
  emptyKeys: () => PULSE_CHOICES.map((choice) => choice.value),
  keysOf: (response) => [response.value],
  rows: (tally, _publicPart, responders) => ({
    rows: PULSE_CHOICES.map(({ value, label }) => ({ label, count: tally[value] || 0, percent: percent(tally[value] || 0, responders) })),
  }),
})

/** A registry of kinds. Wave 2 passes more (learn.*); the activity shape does not change. */
export function createActivityKinds(kinds) {
  const byName = new Map()
  for (const def of kinds) {
    if (!def || typeof def.kind !== 'string' || !KIND_NAME.test(def.kind)) throw new Error(`Activity kind ${def?.kind}: needs a name like poll or learn.quiz`)
    for (const part of KIND_PARTS) if (typeof def[part] !== 'function') throw new Error(`Activity kind ${def.kind}: needs ${part}`)
    if (byName.has(def.kind)) throw new Error(`Activity kind ${def.kind}: declared twice`)
    byName.set(def.kind, def)
  }
  return Object.freeze({
    get: (kind) => byName.get(kind) || null,
    has: (kind) => byName.has(kind),
    list: () => [...byName.keys()],
    with: (more) => createActivityKinds([...byName.values(), ...more]),
  })
}

export const ACTIVITY_KINDS = createActivityKinds([poll, rating, pulse])

/** A new activity, checked and cleaned. A kind that keeps no secrets must have no privatePart. */
export function checkActivity(activity, kinds = ACTIVITY_KINDS) {
  if (!isPlainObject(activity)) return no('An activity is an object.')
  const { id, kind, stepIndex = 0, publicPart, privatePart = null, status = 'open', closesAt = null } = activity
  if (typeof id !== 'string' || !ACTIVITY_ID.test(id)) return no('An activity needs an id.')
  const def = kinds.get(kind)
  if (!def) return no('That kind of activity is not available here.')
  if (!Number.isInteger(stepIndex) || stepIndex < 0) return no('An activity sits on a step (a whole number from 0).')
  if (!ACTIVITY_STATUSES.includes(status)) return no('An activity is open, closed or revealed.')
  if (closesAt !== null && !Number.isFinite(closesAt)) return no('closesAt is a time or null.')
  if (privatePart !== null && !def.keepsPrivate) return no('This kind of activity keeps nothing private.')
  const checked = def.validatePublic(publicPart)
  if (!checked.ok) return checked
  return ok({ id, kind, stepIndex, publicPart: checked.value, privatePart, status, closesAt })
}

/**
 * The id of a round of a question kept with the slate (askId, server/rooms/asks.mjs): the first is the question's own, each
 * time it is asked again in the room is a round of its own, with answers and counts of its own.
 */
export const roundId = (askId, round = 1) => (round > 1 ? `${askId}-r${round}` : askId)
/** The question kept with the slate an activity asks, whichever round it is; an activity of no such question: its own id. */
export const askOf = (activity) => activity?.askId ?? activity?.id ?? null

/** What may leave the server about an activity: never its privatePart. */
export function publicActivity(activity) {
  if (!activity) return null
  const { id, kind, stepIndex, publicPart, status, closesAt } = activity
  return { id, kind, stepIndex, publicPart, status, closesAt: closesAt ?? null }
}
