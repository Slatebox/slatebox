// A learner's answers to the smart components on a course slate (Slatebox Learn: a course IS a slate). Pure: no Meteor,
// no clock. enrollments.mjs (learn.respond with a componentId, learn.tally) reads it, and so do the tests.
//
// A compiled course (course-compile.mjs) splits in two when it is published:
//   content.compiled  what a browser may hold (forClient): the slates, their boards (each board's id IS its componentId),
//                     the tour and the stats. No answer, no reveal, no explanation.
//   secrets.compiled  what only the server reads: { keys: { [slateKey]: { [componentId]: { [keyRef]: entry } } },
//                     releases: { [componentId]: { reveal?, explain?: { [qid]: text } } } }
// packCompiled() makes the two from compileCourse's output; componentsOf() joins them back, one entry per component.
//
// Every answer is the learner's own and goes to learnResponses, never to the slate: the board everyone sees never moves.
// An answer is the engine's QuizResponse (round 2): { t: 'placements' } on a board of columns or a flow's slots, { t:
// 'values' | 'ranges' } on a timeline, an estimate or a spectrum, { t: 'order' } on a ranking, { t: 'parents' } on a
// tree. An older answer (a bare { placements }, or a row kept before round 2 with only placements) reads as
// placements: nothing stored is migrated. A graded component is graded here against its keys (the engine's
// gradeResponse, which grades placements on a quiz exactly as gradeQuiz always did). What a learner is given once they
// answer (the reveal text, a question's explanation, the truth a reveal draws) is released by releaseFor() and only
// then: never with the board, never before their answer, never to anyone else. A tally is counted by tallyOf() from
// everyone's rows: counts by column (polls, scales), a distribution (an axis board's histogram and median) or a
// ranking's Borda points. Aggregates only, never who.
import { axisAnswerCards, axisFraction, gradeResponse as engineGrade, readResponse as engineRead } from 'slateboxjs/workshops/model'
import { rankTally } from 'slateboxjs/workshops/rules'
import { forClient } from '../../imports/api/common/learn/course-compile.mjs'
import { forEqualWords } from '../../imports/api/common/learn/opaque-chips.mjs'
import { LearnError } from './keys.mjs'

const fail = (status, code, message, details) => new LearnError(status, code, message, details)
const COMPONENT_ID = /^[A-Za-z0-9][A-Za-z0-9_:.-]{0,127}$/
// The script kind a compiled component stands for (STATION_KINDS in course-compile.mjs, read backwards). Round 2's six
// catalog kinds are script kinds of the same name (course-script.mjs SCRIPT_KINDS).
export const SCRIPT_KIND = Object.freeze({
  'quick-poll': 'poll', 'confidence-scale': 'confidence', predict: 'predict', reflect: 'reflect', 'graded-sort': 'sort',
  timeline: 'timeline', estimate: 'estimate', spectrum: 'spectrum', rank: 'rank', tree: 'tree', pipeline: 'pipeline',
})
/** Round 2's interaction kinds (wave A): each answered with its own QuizResponse, not a chip in a column. */
export const ROUND2_KINDS = Object.freeze(['timeline', 'estimate', 'spectrum', 'rank', 'tree', 'pipeline'])
/**
 * The fewest answers a class aggregate is shown from (the engine's rankLimits.minClass): with two, "the class" is you
 * and one other person, whose exact answer the spread or the order would give away. Below it the server sends empty
 * bins and no points, whatever the board would draw.
 */
export const MIN_CLASS = 3
/** How many equal slices of the line an axis board's distribution counts in (in the line's own scale). */
export const DISTRIBUTION_BINS = 20

export const isComponentId = (value) => typeof value === 'string' && COMPONENT_ID.test(value)

/** compileCourse's output as the library keeps it: what the version holds (client) and what the pack's secrets hold. */
export function packCompiled(compiled) {
  return { content: forClient(compiled), secrets: { keys: structuredClone(compiled.keys || {}), releases: structuredClone(compiled.releases || {}) } }
}

/**
 * What a published version keeps of its compiled course so its components can be answered (enrollments.mjs
 * componentsFor reads content.compiled and secrets.compiled): on the version, each slate's boards (forClient: no
 * answer, no reveal; the slates' notes and art are the real slates already), and in the secrets, the keys and releases.
 */
export function answerableRecord(compiled) {
  const { content, secrets } = packCompiled(compiled)
  return { content: { v: content.v, slates: (content.slates || []).map((slate) => ({ key: slate.key, boards: slate.boards || [] })) }, secrets }
}

const rulesOf = (model) => model?.behaviour?.rules || []
const ruleOf = (model, kind) => rulesOf(model).find((r) => r.kind === kind && r.on !== false) || null

/** The answer shapes a board takes (QuizResponse tags), from what the board is. */
export function responseTags(model) {
  if (!model) return []
  if (model.kind === 'axis' || model.axis) return model.axis?.range ? ['ranges'] : ['values']
  if (model.rank) return ['order']
  if (model.kind === 'nest' && model.nest?.layout === 'tree' && model.quiz) return ['parents']
  return ['placements']
}

/**
 * Every component of a compiled course, by its id: where it is (slate, stop), what it is (catalog kind, the script kind
 * it stands for), its board (the model a learner answers on) and, server side, its keys and what it releases. Round 2:
 * the tally's `as`, whether the reveal draws the truth, the check group it belongs to (checkStepId: an era check made
 * of one board per question) and the earlier spectrum it pairs with (pairsWith, an interactionId).
 */
export function componentsOf(content, secrets = {}) {
  const out = new Map()
  for (const slate of content?.slates || []) {
    for (const board of slate.boards || []) {
      // the finale's "Was this worth your time?" (course-compile.mjs RATING_STATION) is a scale whose answer is a rating
      const grouped = typeof board.checkStepId === 'string' && board.checkStepId ? board.checkStepId : null
      const kind = board.role === 'rating' ? 'rating'
        : grouped ? (board.kind === 'quiz' ? 'check' : SCRIPT_KIND[board.kind] || board.kind)
          : board.kind === 'quiz' ? (board.role === 'era-check' ? 'eraCheck' : 'check') : (SCRIPT_KIND[board.kind] || board.kind)
      const tally = ruleOf(board.model, 'tally')
      const reveal = ruleOf(board.model, 'reveal')
      out.set(board.id, {
        id: board.id, slate: slate.key, stepId: board.stepId, component: board.kind, role: board.role || null, kind, need: board.need || 'answered',
        interactionId: board.interactionId || null, pathStepId: board.pathStepId || null, model: board.model,
        reveal: reveal?.notes || (board.reveal?.note ? [board.reveal.note] : []),
        // a board with a reveal rule draws the truth only when that rule says truth: true (a prediction's reveal is its
        // note); a graded board with no reveal rule (a ranking, a tree, a flow) is handed its truth once graded
        revealTruth: reveal ? reveal.truth === true : true,
        tally: tally?.show || null,
        tallyAs: tally ? (tally.as || (board.model?.rank ? 'rank' : 'counts')) : null,
        write: ruleOf(board.model, 'write'),
        checkStepId: grouped,
        // its place in the check group (Question 2 of 3 is 1), or null
        place: grouped && Number.isInteger(board.group?.index) ? board.group.index : null,
        pairsWith: typeof board.pairsWith === 'string' && board.pairsWith ? board.pairsWith : null,
        keys: secrets?.keys?.[slate.key]?.[board.id] || null,
        release: secrets?.releases?.[board.id] || null,
      })
    }
  }
  return out
}

/** The kinds that take a key and are graded on the server: any board with an answer rule (a quiz, an axis, a ranking, a tree, a flow). */
export const graded = (component) => Boolean(ruleOf(component?.model, 'answer')?.questions?.length && (component.model.quiz || responseTags(component.model)[0] !== 'placements' || component.model.lanes?.some((lane) => lane.station)))

/** A row as it was kept, as a QuizResponse: round 2 rows keep `response`; older ones only their placements. */
export function responseOfRow(row) {
  if (row?.response && typeof row.response === 'object' && typeof row.response.t === 'string') return row.response
  if (Array.isArray(row?.placements)) return { t: 'placements', placements: row.placements }
  return null
}

/**
 * A learner's answer to a component as the server keeps it, or throws invalid_request. A board takes the engine's
 * QuizResponse ({ t, ... }), read against the board by readResponse; a bare { placements: [...] } or a list of
 * placements (the shape before round 2) reads as { t: 'placements' }. A reflect board takes { text } (one line of
 * plain words, cut to its write rule's room). → { response, placements? } or { text }.
 */
export function readComponentAnswer(component, answer, grade = {}) {
  const bad = (message) => fail(400, 'invalid_request', message)
  if (component.write) {
    const raw = typeof answer === 'string' ? answer : answer?.text
    // eslint-disable-next-line no-control-regex
    const words = typeof raw === 'string' ? raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : ''
    if (!words) throw bad('Write a few words, or skip this one.')
    return { text: Array.from(words).slice(0, component.write.maxChars || 600).join('').trimEnd() }
  }
  const model = component.model
  const tags = responseTags(model)
  if (!model || (!model.quiz && tags[0] === 'placements' && !model.lanes?.some((lane) => lane.station))) throw bad('This component takes no answer.')
  const tagged = answer && typeof answer === 'object' && !Array.isArray(answer) && typeof answer.t === 'string'
  const legacy = Array.isArray(answer) ? answer : Array.isArray(answer?.placements) && !tagged ? answer.placements : null
  if (!tagged && !legacy) throw bad(tags[0] === 'placements' ? 'Move your chip into a column to answer.' : 'Place your answer on the board, then send it.')
  const input = tagged ? answer : { t: 'placements', placements: legacy }
  if (!tags.includes(input.t)) throw bad(`This component takes ${tags.join(' or ')}, not ${input.t}.`)
  let response
  try {
    // placements on a quiz go through the injected reader as they always did (readPlacements); every shape else
    // through the engine's readResponse
    if (input.t === 'placements' && model.quiz && grade.read && !grade.response) response = { t: 'placements', placements: grade.read(model, input.placements) }
    else response = (grade.response || engineRead)(model, input)
  } catch (error) {
    throw bad(error?.message || 'That answer does not fit this component.')
  }
  if (response.t === 'placements') {
    const tray = model.quiz?.tray
    const out = response.placements.filter((p) => p.laneId !== tray)
    if (!out.length) throw bad('Move your chip out of the tray to answer.')
    // a component with one question and one chip (a poll, a scale, a prediction, a single check) takes one column
    return { response: { t: 'placements', placements: out }, placements: out }
  }
  if (response.t === 'values' || response.t === 'ranges') {
    if (!Object.keys(response.at).length) throw bad('Place your marker on the line to answer.')
  } else if (response.t === 'order') {
    if (!response.order.length) throw bad('Rank at least one card to answer.')
  } else if (response.t === 'parents') {
    if (!Object.values(response.parent).some((p) => p !== null)) throw bad('Put a card under another to answer.')
  }
  return { response }
}

/** An axis answer's one number per card: a value, or a range's middle (geometric on a log line). */
function valuesOf(model, response) {
  if (response?.t === 'values') return response.at
  if (response?.t === 'ranges') {
    const log = model?.axis?.scale === 'log'
    return Object.fromEntries(Object.entries(response.at).map(([id, [lo, hi]]) => [id, log ? Math.sqrt(lo * hi) : (lo + hi) / 2]))
  }
  return {}
}

/**
 * The answer in the words the course's results already read (course-script.mjs resultsSummary): a poll or prediction
 * the chosen column's index, a scale its point (1 up), a check its index (a multi check its indexes), a reflection its
 * words. Columns c1, c2 ... are the choices in order (course-compile.mjs choiceLanes). Round 2: an estimate's or a
 * spectrum's number (a range's [low, high]), a ranking's order, a timeline's values by chip, a tree's parents, a flow's
 * card by slot.
 */
export function legacyAnswer(component, clean) {
  if (clean?.text !== undefined) return clean.text
  const response = clean?.response
  if (response && response.t !== 'placements') {
    if (response.t === 'values') {
      const values = Object.values(response.at)
      return component.kind === 'timeline' || values.length !== 1 ? { ...response.at } : values[0]
    }
    if (response.t === 'ranges') { const ranges = Object.values(response.at); return ranges.length === 1 ? [...ranges[0]] : { ...response.at } }
    if (response.t === 'order') return [...response.order]
    if (response.t === 'parents') return { ...response.parent }
    return null
  }
  if (component.kind === 'pipeline') return Object.fromEntries((clean?.placements || []).map((p) => [p.laneId, p.cardId]))
  const lanes = (clean?.placements || []).map((p) => /^c(\d+)$/.exec(p.laneId)?.[1]).filter(Boolean).map((n) => Number(n) - 1)
  if (component.kind === 'confidence' || component.kind === 'rating') return lanes.length ? lanes[0] + 1 : null
  if (component.kind === 'check') {
    const rule = ruleOf(component.model, 'answer')
    if (rule?.questions?.[0]?.type === 'multi') return [...new Set(lanes)].sort((a, b) => a - b)
  }
  if (component.kind === 'eraCheck' || component.kind === 'sort') return null
  return lanes.length ? lanes[0] : null
}

/**
 * Grade a learner's answer on a graded component against its keys (the engine's gradeResponse: placements on a quiz
 * exactly as gradeQuiz, round 2's questions with partial credit). → { score, max, percent, perQuestion, truth? } or
 * throws no_key when the course keeps no answers for it. The truth (what a reveal draws: the true values, the right
 * order, the expert tree, the slots and their captions) comes off the per-question results: it is released to this
 * learner by releaseFor, never kept beside their marks.
 */
export function gradeComponent(component, clean, grade = {}) {
  if (!graded(component)) return null
  if (!component.keys) throw fail(409, 'no_key', 'This question can’t be graded just now. Try again later.')
  const response = clean.response || { t: 'placements', placements: clean.placements || [] }
  const keys = response.t === 'placements' ? forEqualWords(component.model, component.keys, response.placements) : component.keys
  let out
  try {
    if (response.t === 'placements' && component.model.quiz && grade.quiz && !grade.gradeResponse && !needsResponseGrader(component.model)) out = grade.quiz(component.model, response.placements, keys)
    else out = (grade.gradeResponse || engineGrade)(component.model, response, keys)
  } catch (error) {
    throw fail(400, 'invalid_request', error?.message || 'That answer can’t be graded on this component.')
  }
  const truths = []
  const perQuestion = (out.perQuestion || []).map((q) => {
    if (!q.truth) return q
    const { truth, ...rest } = q
    truths.push(truth)
    return rest
  })
  const percent = out.max ? Math.round((out.score / out.max) * 100) : 0
  return { score: out.score, max: out.max, percent, perQuestion, ...(truths.length && { truth: truths.length === 1 ? truths[0] : truths }) }
}

/** Whether a board's answer rule asks a round 2 question (gradeQuiz can't grade it). */
function needsResponseGrader(model) {
  return (ruleOf(model, 'answer')?.questions || []).some((q) => ['place', 'estimate', 'rank', 'tree', 'slot'].includes(q.type))
}

/**
 * What the learner is given once they have answered (never before): a prediction's reveal text with the notes it is
 * drawn into (the board's reveal rule), each graded question's explanation, and (round 2) the truth a reveal draws for
 * them once graded (`truth`, from gradeComponent; withheld when the board has a reveal rule that does not say truth).
 * `answered` false gives nothing.
 */
export function releaseFor(component, { answered = false, perQuestion = null, truth = null } = {}) {
  if (!answered) return null
  const out = {}
  const reveal = component?.release?.reveal
  if (reveal) out.reveal = { text: String(reveal), notes: [...component.reveal] }
  const explain = component?.release?.explain
  if (explain) {
    // an explanation is said for a question once it is graded (every question of a graded answer is)
    const qids = Array.isArray(perQuestion) ? perQuestion.map((q) => q.qid) : Object.keys(explain)
    const said = Object.fromEntries(qids.filter((qid) => explain[qid]).map((qid) => [qid, String(explain[qid])]))
    if (Object.keys(said).length) out.explain = said
  }
  if (truth && component?.revealTruth !== false) out.truth = structuredClone(truth)
  return Object.keys(out).length ? out : null
}

const median = (list, log = false) => {
  if (!list.length) return null
  const sorted = [...list].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  if (sorted.length % 2) return sorted[mid]
  return log ? Math.sqrt(sorted[mid - 1] * sorted[mid]) : (sorted[mid - 1] + sorted[mid]) / 2
}

/** The one card an axis board's class spread is counted for (a spectrum's `me`, an estimate's `guess`), or null. */
function spreadCard(model) {
  const cards = model?.axis ? axisAnswerCards(model) : []
  return cards.length === 1 ? cards[0] : null
}

/** Each row's number on an axis board (its one answer card), for the class's spread. */
function classValues(model, rows) {
  const card = spreadCard(model)
  if (!card) return []
  const out = []
  for (const row of rows || []) {
    const value = valuesOf(model, responseOfRow(row))[card]
    if (Number.isFinite(value)) out.push(value)
  }
  return out
}

/**
 * An axis board's class spread: DISTRIBUTION_BINS equal slices of the line (a log line's by powers), how many answers
 * fell in each, how many answered and their median. Below MIN_CLASS answers the bins stay empty and there is no median.
 * The engine's Workshop.tally as 'distribution' (aggregates only, never who).
 */
export function distributionOf(component, rows) {
  const model = component.model
  const values = classValues(model, rows)
  const bins = Array.from({ length: DISTRIBUTION_BINS }, () => 0)
  const n = values.length
  if (n < MIN_CLASS) return { as: 'distribution', bins, n }
  for (const value of values) {
    const f = Math.min(Math.max(axisFraction(model.axis, value), 0), 1)
    bins[Math.min(DISTRIBUTION_BINS - 1, Math.floor(f * DISTRIBUTION_BINS))] += 1
  }
  return { as: 'distribution', bins, n, median: median(values, model.axis.scale === 'log') }
}

/**
 * A ranking's class tally: Borda points per item (the first of m places counted earns m, the last 1, an item left out
 * 0; m is the board's top n, else every item), how many answered, and each item's mean. Below MIN_CLASS no points.
 * The engine's Workshop.tally as 'rank' is { as, points, n }; `means` is beside it for reports and agents.
 */
export function rankTallyOf(component, rows) {
  const model = component.model
  const items = model.quiz ? [...new Set(model.quiz.questions.flatMap((q) => q.cards))] : (model.cards || []).map((c) => c.id)
  const orders = (rows || []).map(responseOfRow).filter((response) => response?.t === 'order').map((response) => response.order)
  // the engine's one Borda count (learnKinds.ts rankTally): the orders are dropped once summed
  const { points, n } = rankTally(orders, items, model.rank?.top)
  if (n < MIN_CLASS) return { tally: { as: 'rank', points: {}, n }, means: {} }
  const means = Object.fromEntries(items.map((id) => [id, Math.round((points[id] / n) * 100) / 100]))
  return { tally: { as: 'rank', points, n }, means }
}

/**
 * The class's tally for a component, by what its tally rule shows: counts per column (a poll, a scale: today's), a
 * distribution (an axis board), or a ranking's Borda points. Numbers only: no row's learner, answer time or anything
 * else leaves this function. → { counts, total } (today's) | { as, tally, total } (`tally` is the engine's Workshop.tally).
 */
export function tallyOf(component, rows) {
  const as = component.tallyAs || 'counts'
  if (as === 'distribution') {
    const tally = distributionOf(component, rows)
    return { as, tally, total: tally.n }
  }
  if (as === 'rank') {
    const { tally, means } = rankTallyOf(component, rows)
    return { as, tally, means, total: tally.n }
  }
  const quiz = component.model?.quiz
  const counts = {}
  for (const lane of component.model?.lanes || []) if (lane.id !== quiz?.tray) counts[lane.id] = 0
  let total = 0
  for (const row of rows || []) {
    const response = responseOfRow(row)
    const lanes = new Set((response?.t === 'placements' ? response.placements : []).map((p) => p.laneId).filter((id) => id in counts))
    if (!lanes.size) continue
    total += 1
    for (const id of lanes) counts[id] += 1
  }
  return { counts, total }
}

/**
 * Whether this person may see a component's tally now: its rule's show, their answer, whether they are its host. A
 * graded component never shows an always-on tally before this learner's answer is graded: the class's spread or order
 * would stand in for the key, so 'always' on a graded board waits for their answer like 'after-answer'.
 */
export function maySeeTally(component, { answered = false, host = false } = {}) {
  if (!component.tally) return false
  if (component.tally === 'host') return host
  if (component.tally === 'always' && !graded(component)) return true
  return answered || host
}

/** How far an estimate is from the truth: by ratio on a log line, by distance on a linear one. */
function estimateError(model, value, truth) {
  if (model?.axis?.scale === 'log') return value > 0 && truth > 0 ? Math.abs(Math.log10(value / truth)) : Infinity
  return Math.abs(value - truth)
}

/** The true number an estimate's key holds, or null. */
function estimateTruth(component) {
  const question = (ruleOf(component.model, 'answer')?.questions || []).find((q) => q.type === 'estimate')
  const value = question ? component.keys?.[question.keyRef]?.value : undefined
  return Number.isFinite(value) ? value : null
}

/**
 * The estimate's delight, said by the server from everyone's answers: whether this learner came closer to the truth
 * than most of the class (more than half of the others). A yes or no only: never anyone else's number, never how many
 * were closer, and nothing below MIN_CLASS answers (yours and at least two others). null when it can't be said.
 */
export function closerThanMost(component, rows, own) {
  const truth = estimateTruth(component)
  const card = spreadCard(component.model)
  if (truth === null || !card || !own) return null
  const mine = valuesOf(component.model, responseOfRow(own))[card]
  if (!Number.isFinite(mine)) return null
  const others = (rows || []).filter((row) => row && row._id !== own._id && (!own.enrollmentId || row.enrollmentId !== own.enrollmentId))
    .map((row) => valuesOf(component.model, responseOfRow(row))[card]).filter(Number.isFinite)
  if (others.length + 1 < MIN_CLASS) return null
  const e = estimateError(component.model, mine, truth)
  const farther = others.filter((value) => estimateError(component.model, value, truth) > e).length
  return farther > others.length / 2
}

/**
 * A check group (an era check made of one board per question, every board sharing checkStepId): its pass mark is a
 * percentage over the group's summed points, so a 75% or an 80% mark means what it meant when the check was one board.
 * `members` the group's components (in course order), `rowOf(id)` this learner's row for each. → { checkStepId,
 * answered, of, complete, score, max, percent, passed, perQuestion }: complete once every board is answered; passed
 * only then, at or over the mark.
 */
export function gradeGroup(members, rowOf, passMark) {
  const list = [...(members || [])]
  let score = 0
  let max = 0
  let answered = 0
  const perQuestion = []
  for (const member of list) {
    const row = rowOf(member.id)
    if (!row || !Number.isFinite(row.max)) continue
    answered += 1
    score += Number(row.score) || 0
    max += row.max
    for (const q of row.perQuestion || []) perQuestion.push({ ...q, componentId: member.id })
  }
  const complete = list.length > 0 && answered === list.length
  const percent = max > 0 ? Math.round((score / max) * 100) : 0
  return {
    checkStepId: list[0]?.checkStepId || null, answered, of: list.length, complete,
    score: Math.round(score * 1000) / 1000, max, percent, passed: complete && percent >= passMark, perQuestion,
  }
}

/**
 * A spectrum asked again (pairsWith: the interactionId of the earlier one): the learner's OWN earlier answer, from
 * their own rows only, so the board can draw how far they moved. Never anyone else's. → { interactionId, componentId,
 * at } or null when they have not answered the earlier one.
 */
export function pairedAnswer(component, components, ownRows) {
  if (!component?.pairsWith) return null
  const earlier = [...(components?.values?.() || [])].find((c) => c.interactionId === component.pairsWith && c.id !== component.id)
  if (!earlier) return null
  const row = (ownRows || []).find((r) => r.componentId === earlier.id)
  const response = responseOfRow(row)
  if (!response || (response.t !== 'values' && response.t !== 'ranges')) return null
  return { interactionId: earlier.interactionId, componentId: earlier.id, at: { ...valuesOf(earlier.model, response) } }
}

/**
 * What the course's owner sees of a round 2 component in the results (course-script.mjs report rows read them): how
 * many answered, and per kind an estimate's class median and median error (by ratio on a log line, in the line's unit
 * on a linear one), a ranking's Borda points, means and class order, a spectrum's or timeline's spread, a graded
 * board's mean score. Aggregates only, never who; below MIN_CLASS only the count.
 */
export function componentAggregate(component, rows) {
  const answered = (rows || []).filter((row) => responseOfRow(row)).length
  const out = { componentId: component.id, interactionId: component.interactionId || null, kind: component.kind, answered }
  if (answered < MIN_CLASS) return out
  const scored = (rows || []).filter((row) => Number.isFinite(row?.max) && row.max > 0)
  if (scored.length) out.meanPercent = Math.round(scored.reduce((sum, row) => sum + (row.score / row.max) * 100, 0) / scored.length)
  if (component.model?.axis) {
    const values = classValues(component.model, rows)
    if (values.length) out.median = median(values, component.model.axis.scale === 'log')
    const truth = estimateTruth(component)
    if (truth !== null && values.length) {
      const errors = values.map((value) => estimateError(component.model, value, truth))
      const mid = median(errors)
      // a log line's error said as a factor ("off by 1.8x"); a linear one's in the line's own unit
      out.medianError = component.model.axis.scale === 'log' ? { factor: Math.round(10 ** mid * 100) / 100 } : { abs: Math.round(mid * 1000) / 1000 }
    }
    if (component.tallyAs === 'distribution') out.distribution = distributionOf(component, rows)
  }
  if (component.model?.rank) {
    const { tally, means } = rankTallyOf(component, rows)
    out.borda = { points: tally.points, n: tally.n, means, order: Object.keys(tally.points).sort((a, b) => tally.points[b] - tally.points[a]) }
  }
  return out
}
