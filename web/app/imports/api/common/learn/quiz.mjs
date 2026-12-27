// Knowledge checks (Slatebox Learn): the parts every surface shares, without Meteor or the engine.
//
// A knowledge check is a board of columns whose cards are answer chips (the engine's quiz.ts: Workshop.quiz holds
// its questions, its answer rule says how each is graded). Its answers are never on the board: they are kept in the
// server's key store (server/learn/keys.mjs), by the keyRef the answer rule names, and read only by people who may
// edit the slate. Two things here:
//   splitAnswerKeys  a chat or exec edit that writes an answer rule may carry each question's answer as `key`: it is
//                    taken out of the edit (which then holds only the keyRef) and goes to the key store instead.
//   buildQuizBoard   a knowledge check from plain questions (smartComponents.draft kind quiz): the board, and its key.

import { opaqueChips } from './opaque-chips.mjs'

export const QUIZ_LIMITS = Object.freeze({ questions: 12, prompt: 300, choice: 60, chip: 80, explain: 300, choices: 4, matchItems: 6, cards: 24 })
export const QUIZ_TYPES = Object.freeze(['single', 'multi', 'truefalse', 'order', 'match'])

const slug = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

// By lot, so that two chips of the same words do not say which was written first.
const drawn = (ids) => ids.map((id) => [Math.random(), id]).sort(([a], [b]) => a - b).map(([, id]) => id)

/** The keyRef a question's answer is kept under when the edit names none. */
export const keyRefFor = (qid) => ('k-' + String(qid)).slice(0, 64)

/**
 * Take the answers out of rule edits: add_rule of an answer rule, and set_rule with questions. Each question that
 * carries `key` loses it (and gains a keyRef when it had none); the answers come back by keyRef. Nothing is changed in
 * place. → { edits, keys } (keys is {} when no edit carried one).
 */
export function splitAnswerKeys(edits) {
  const keys = {}
  if (!Array.isArray(edits)) return { edits, keys }
  const take = (questions) => questions.map((question) => {
    if (!plain(question) || !('key' in question)) return question
    const { key, ...rest } = question
    const keyRef = typeof rest.keyRef === 'string' && slug.test(rest.keyRef) ? rest.keyRef : keyRefFor(rest.qid)
    keys[keyRef] = key
    return { ...rest, keyRef }
  })
  const out = edits.map((edit) => {
    if (!plain(edit)) return edit
    if (edit.kind === 'add_rule' && plain(edit.rule) && edit.rule.kind === 'answer' && Array.isArray(edit.rule.questions))
      return { ...edit, rule: { ...edit.rule, questions: take(edit.rule.questions) } }
    if (edit.kind === 'set_rule' && Array.isArray(edit.questions)) return { ...edit, questions: take(edit.questions) }
    return edit
  })
  return { edits: out, keys }
}

/** Whether any edit in a list writes an answer key (so the caller needs the key store). */
export const carriesAnswerKeys = (edits) => Object.keys(splitAnswerKeys(edits).keys).length > 0

const fail = (message, field) => Object.assign(new Error(message), { status: 400, code: 'invalid_request', ...(field && { details: { field } }) })
function words(value, limit, what, field) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > limit) throw fail(`${what} has 1 to ${limit} characters.`, field)
  // eslint-disable-next-line no-control-regex
  return value.trim().replace(/[\u0000-\u001f\u007f]+/g, ' ')
}
const ordinal = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th')

/**
 * A knowledge check from plain questions. Each question:
 *   single     { prompt, choices: [2 to 4], answer: the right choice (its text or its index) }
 *   truefalse  { prompt, answer: true or false }
 *   multi      { prompt, choices: [2 to 4], answer: [the right choices] }
 *   order      { prompt, items: [2 to 4, first to last] }  (the chips lie in an order that says nothing of it)
 *   match      { prompt, targets: [2 to 4], pairs: [{ item, target }, 1 to 6] }
 * and optionally explain (said after the answer is graded). → { workshop, keys }: the board (with its answer rule,
 * which holds no answer) and its answers by keyRef, for the key store.
 */
export function buildQuizBoard(from) {
  const { workshop, keys } = quizBoardByPlace(from)
  return opaqueChips(workshop, keys, { inTurn: drawn })
}

/** The same board with its chips still named by their place, first to last, so it tells the answer: only for a caller that names them itself (course-stations.mjs). */
export function quizBoardByPlace({ title, mode = 'practice', questions, by = 'Slatebox', at = new Date(0).toISOString() } = {}) {
  if (!Array.isArray(questions) || questions.length < 1 || questions.length > QUIZ_LIMITS.questions) throw fail(`A knowledge check has 1 to ${QUIZ_LIMITS.questions} questions.`, 'questions')
  if (mode !== 'practice' && mode !== 'graded') throw fail('A knowledge check is for practice or graded.', 'mode')
  const cards = []
  const stages = []
  const rules = []
  const keys = {}
  let widest = 2
  questions.forEach((raw, i) => {
    const n = i + 1
    const field = `questions[${i}]`
    if (!plain(raw)) throw fail(`Question ${n} is an object.`, field)
    const type = raw.type
    if (!QUIZ_TYPES.includes(type)) throw fail(`Question ${n} is single, multi, truefalse, order or match.`, field)
    const qid = 'q' + n
    const keyRef = keyRefFor(qid)
    const prompt = words(raw.prompt, QUIZ_LIMITS.prompt, `Question ${n}`, field)
    const chip = (k, label) => {
      const id = `${qid}-${k}`
      cards.push({ id, label: words(label, QUIZ_LIMITS.chip, `An answer chip of question ${n}`, field), laneId: 'answers' })
      return id
    }
    const list = (value, what, min = 2, max = QUIZ_LIMITS.choices) => {
      if (!Array.isArray(value) || value.length < min || value.length > max) throw fail(`Question ${n} has ${min} to ${max} ${what}.`, field)
      const out = value.map((item) => words(item, QUIZ_LIMITS.choice, `A choice of question ${n}`, field))
      if (new Set(out.map((item) => item.toLowerCase())).size !== out.length) throw fail(`Question ${n} names each of its ${what} once.`, field)
      return out
    }
    const pick = (labels, answer) => {
      const at = typeof answer === 'number' ? answer : labels.findIndex((label) => label.toLowerCase() === String(answer ?? '').trim().toLowerCase())
      if (!Number.isInteger(at) || at < 0 || at >= labels.length) throw fail(`Question ${n}'s answer is one of its choices.`, field)
      return at
    }
    const lanesOf = (k) => Array.from({ length: k }, (_, j) => 'c' + (j + 1))
    let labels, chips, key
    if (type === 'single' || type === 'truefalse') {
      labels = type === 'truefalse' ? ['True', 'False'] : list(raw.choices, 'choices')
      if (type === 'truefalse' && typeof raw.answer !== 'boolean') throw fail(`Question ${n}'s answer is true or false.`, field)
      const at = type === 'truefalse' ? (raw.answer ? 0 : 1) : pick(labels, raw.answer)
      chips = [chip('answer', 'Your answer')]
      key = { lane: lanesOf(labels.length)[at] }
    } else if (type === 'multi') {
      labels = list(raw.choices, 'choices')
      if (!Array.isArray(raw.answer) || raw.answer.length < 1) throw fail(`Question ${n}'s answer lists the right choices.`, field)
      const right = [...new Set(raw.answer.map((answer) => pick(labels, answer)))]
      chips = labels.map((_, j) => chip('pick' + (j + 1), 'Pick'))
      key = { lanes: right.sort((a, b) => a - b).map((j) => lanesOf(labels.length)[j]) }
    } else if (type === 'order') {
      const items = list(raw.items, 'items')
      labels = items.map((_, j) => ordinal(j + 1))
      const ids = items.map((_, j) => `${qid}-i${j + 1}`)
      chips = items.map((item, j) => { cards.push({ id: ids[j], label: words(item, QUIZ_LIMITS.chip, 'An item', field), laneId: 'answers' }); return ids[j] })
      key = { order: ids }
    } else {
      labels = list(raw.targets, 'targets')
      if (!Array.isArray(raw.pairs) || raw.pairs.length < 1 || raw.pairs.length > QUIZ_LIMITS.matchItems) throw fail(`Question ${n} pairs 1 to ${QUIZ_LIMITS.matchItems} items with its targets.`, field)
      const pairs = {}
      chips = raw.pairs.map((pair, j) => {
        if (!plain(pair)) throw fail(`Question ${n} pairs each item with a target.`, field)
        const id = chip('m' + (j + 1), pair.item)
        pairs[id] = lanesOf(labels.length)[pick(labels, pair.target)]
        return id
      })
      key = { pairs }
    }
    widest = Math.max(widest, labels.length)
    stages.push({ qid, prompt, lanes: lanesOf(labels.length), labels, cards: chips })
    rules.push({ qid, type, keyRef, ...(raw.explain !== undefined && { explain: words(raw.explain, QUIZ_LIMITS.explain, `Question ${n}'s explanation`, field) }) })
    keys[keyRef] = key
  })
  if (cards.length > QUIZ_LIMITS.cards) throw fail(`A knowledge check holds up to ${QUIZ_LIMITS.cards} answer chips. Split it into two checks.`, 'questions')
  const letters = ['A', 'B', 'C', 'D']
  const workshop = {
    version: 1,
    title: words(title || 'Knowledge check', 120, 'The title', 'title'),
    lanes: [{ id: 'answers', label: 'Answers' }, ...Array.from({ length: widest }, (_, j) => ({ id: 'c' + (j + 1), label: letters[j] }))],
    cards,
    quiz: { mode, tray: 'answers', questions: stages },
    behaviour: { version: 1, rev: 1, rules: [{ id: 'rule-1', kind: 'answer', on: true, severity: 'warn', set: { by: String(by).slice(0, 80), at, via: 'exec' }, questions: rules }] },
  }
  return { workshop, keys }
}

/** "3 of 4". */
export const scoreText = (score, max) => `${score} of ${max}`
