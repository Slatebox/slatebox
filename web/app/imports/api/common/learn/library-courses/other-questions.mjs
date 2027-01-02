// The other questions of the library courses' badge checks: what a second and a third attempt ask in place of the first
// (server/learn/check-guide.mjs formFor; docs/courses.md, "Badge checks in a library course"). Each course keeps its
// own beside its entry, in <slug>.questions.mjs, by check and in the order of the check's questions:
//
//   export const OTHER_QUESTIONS = { 'check-prepare': [[second, third], [second, third], ...], ... }
//
// withOtherQuestions hangs them on the entry's questions as `alternates`. Server only, like the entry: they hold answers.
// The rules for writing one (checked by scripts/learn-other-questions.test.mjs):
//   the same kind, about the same facts, and as many choices, chips, cards or pieces as the first one, so every attempt
//   proves the same thing and fits the same board
//   one clearly right answer, taught before the check in the full run and in the quick run
//   never the first question in other words with the same answer, unless the way to it differs
//   a reason in one or two sentences
//
// Each maker below writes one question; what it leaves out (kind, facts, line, unit, tolerance) it takes from the first.
import { ym } from './interactions.mjs'

const STAR = '*'
const right = (choice) => choice.startsWith(STAR)
const plain = (choice) => (right(choice) ? choice.slice(STAR.length) : choice)

/** True or false. */
export const says = (answer, prompt, explain, extra = {}) => ({ type: 'truefalse', prompt, answer, explain, ...extra })
/** One right choice, marked with a star: ['A town', '*A river', 'A hill']. */
export const pick = (prompt, choices, explain, extra = {}) => ({ type: 'single', prompt, choices: choices.map(plain), answer: plain(choices.find(right)), explain, ...extra })
/** Every right choice is marked with a star. */
export const picks = (prompt, choices, explain, extra = {}) => ({ type: 'multi', prompt, choices: choices.map(plain), answer: choices.filter(right).map(plain), explain, ...extra })
/** Pairs of [item, its column, the fact]; `columns` in the order they are shown. */
export const match = (prompt, columns, pairs, explain, extra = {}) => ({ type: 'match', prompt, targets: columns, pairs: pairs.map(([item, target, factId]) => ({ item, target, ...(factId && { factId }) })), explain, ...extra })
/** Items first to last. */
export const order = (prompt, items, explain, extra = {}) => ({ type: 'order', prompt, items, explain, ...extra })
/** One number on a line. Worked out from what was taught: derive: true. */
export const number = (prompt, answer, explain, extra = {}) => ({ type: 'estimate', prompt, answer, explain, ...extra })
/** Chips of [label, when, the fact]: a year, or a month as '2019-02'. */
const at = (when) => (typeof when === 'string' ? ym(...when.split('-').map(Number)) : when)
export const place = (prompt, chips, explain, { range, ...extra } = {}) => ({ type: 'place', prompt, chips: chips.map(([label, when, factId], i) => ({ id: `t${i + 1}`, label, at: at(when), ...(factId && { factId }) })), explain, ...(range && { range: range.map(at) }), ...extra })
/**
 * Parents of [name, [card, the fact], ...]. 'A > B' hangs B under A, a star before a name leaves that parent to be placed
 * too ('Phishing > *Vishing'), and ROOT holds the cards that belong right under the root.
 */
export const ROOT = 'root'
export const tree = (prompt, root, branches, explain, extra = {}) => {
  const parents = branches.filter(([name]) => name !== ROOT).map(([name]) => name.split(' > '))
  const idOf = (name) => `p${parents.findIndex((own) => plain(own.at(-1)) === name) + 1}`
  return {
    type: 'tree', prompt, root,
    parents: parents.map((own, i) => ({ id: `p${i + 1}`, label: plain(own.at(-1)), ...(own.length > 1 && { under: idOf(own[0]) }), ...(right(own.at(-1)) && { place: true }) })),
    cards: branches.flatMap(([name, ...cards], i) => cards.map(([label, factId], j) => ({ id: `c${i + 1}-${j + 1}`, label, under: name === ROOT ? ROOT : idOf(plain(name.split(' > ').at(-1))), ...(factId && { factId }) }))),
    explain, ...extra,
  }
}
/** Steps of [place name, what it says once checked, the piece, the fact], first to last, then the pieces that fit nowhere. */
export const flow = (prompt, steps, decoys, explain, extra = {}) => ({
  type: 'slot', prompt, slots: steps.map(([label, caption], i) => ({ id: `s${i + 1}`, label, caption })),
  pieces: [...steps.map(([, , label, factId], i) => ({ id: `m${i + 1}`, label, slot: `s${i + 1}`, ...(factId && { factId }) })), ...decoys.map((label, i) => ({ id: `d${i + 1}`, label, slot: null }))],
  explain, ...extra,
})

// what another question takes from the first one of its place when it says nothing itself
const SHARED = Object.freeze({ estimate: ['scale', 'range', 'unit', 'format', 'mode', 'tolerance'], place: ['unit', 'range', 'tolerance'] })
const parts = (q) => ['chips', 'pieces', 'cards', 'pairs'].flatMap((key) => (q[key] || []).map((part) => part.factId)).filter(Boolean)

function whole(other, first) {
  const out = { ...(first.teaches && { teaches: first.teaches }), ...other }
  for (const key of SHARED[other.type] || []) if (out[key] === undefined && first[key] !== undefined) out[key] = first[key]
  // the facts its own chips, cards, pieces or pairs name, else those of the first question
  if (!out.factId) {
    const own = parts(out)
    out.factId = own[0] || first.factId
    if (!own.length && first.factIds) out.factIds = first.factIds
  }
  return out
}

/** An entry's steps with the other questions of its checks. Throws when a check or a place is missing. */
export function withOtherQuestions(steps, others) {
  for (const id of Object.keys(others)) if (!steps.some((s) => s.kind === 'check' && s.stepId === id)) throw new Error(`other questions: no check called ${id}`)
  return steps.map((step) => {
    const mine = others[step.stepId]
    if (!mine) return step
    if (mine.length !== step.questions.length) throw new Error(`other questions: ${step.stepId} has ${step.questions.length} questions, not ${mine.length}`)
    return { ...step, questions: step.questions.map((first, i) => ({ ...first, alternates: mine[i].map((other) => whole(other, first)) })) }
  })
}
