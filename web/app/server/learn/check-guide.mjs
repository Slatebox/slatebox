// What a learner is told between two attempts at a badge check, and what each attempt asks (owner 2026-12-25: "i need
// more guidance during these courses on the things I got wrong ... if they can simply retry then there is no true testing
// of knowledge"). Pure: no Meteor, no store, no clock. enrollments.mjs calls it; the browser never holds it, because it
// reads the questions with their answers.
//
//   nameStops      after a failed attempt: the one to three stops that taught what was missed. Topics, never questions:
//                  a list that would settle a question the score alone leaves open is widened to all the check's stops
//   practiceAsk    one short question about a stop, made of the course's own facts. Every statement in it is true and was
//                  taught, and which ones are picked never depends on what was missed
//   formFor        which question each place of the check asks in attempt n, where its author wrote others (alternates)
//   laneOrder      the choices of a question in another order for each attempt
//   rightWords     a question’s right answer in words (enrollments.mjs says it after a pass, and only then)
//
// The review is kept on the failed attempt itself (learnAttempts.review), so it follows a guest into their account:
//   { v: 1, wide?, stops: [{ stopId, ask: { factIds: [a, b, c], right } | null }], done: { [stopId]: Date } }
import { createHash } from 'node:crypto'
import { validateWorkshop } from 'slateboxjs/workshops/model'
import { axisText } from 'slateboxjs/workshops/rules'
import { answerStage } from '../../imports/api/common/learn/answer-view.mjs'
import { teachingStep } from '../../imports/api/common/learn/assessment.mjs'
import { FREE_CHOICES } from '../../imports/api/common/learn/course-cards.mjs'
import { factIdsOf, teachText } from '../../imports/api/common/learn/course-teach.mjs'
import { GROUP_TYPES, groupQuestionProblems } from '../../imports/api/common/learn/course-script.mjs'
import { STATION_BUILDERS, groupMembers } from '../../imports/api/common/learn/course-stations.mjs'

/** The most stops named after a failed attempt, the statements in a practice question, the other questions one may have. */
export const GUIDE_LIMITS = Object.freeze({ stops: 3, statements: 3, statementChars: 320, alternates: 6 })
/** The rules an attempt is started under, kept on it: 2 names topics after a failed attempt (what a new badge states). */
export const CHECK_RULES = 2

const list = (value) => (Array.isArray(value) ? value : [])
const uniq = (items) => [...new Set(items)]
const text = (value) => (typeof value === 'string' ? value.trim() : '')
const TEACHING = new Set(['exhibit', 'chapter', 'artifact', 'video'])
const withoutPool = ({ alternates: _a, ...question }) => question

/** A small random made from words: the same seed gives the same numbers, on every server. */
function seeded(seed) {
  let a = createHash('sha256').update(String(seed)).digest().readUInt32LE(0)
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
function shuffled(items, random) {
  const out = [...items]
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

// ---- where something was taught --------------------------------------------------------------------------------------

/** The steps before a check that teach, in course order (every one of the course when the check is no step of it). */
function lessonsBefore(script, pathStepId) {
  const steps = list(script?.steps)
  const at = steps.findIndex((s) => s?.kind === 'eraCheck' && s.pathStepId === pathStepId)
  return steps.slice(0, at < 0 ? steps.length : at).filter((s) => TEACHING.has(s?.kind))
}
const lessonOf = (facts, factId) => list(facts).find((f) => f.id === factId)?.lessonId || /^(.+?)-f\d+$/.exec(String(factId))?.[1] || null

/** Every step that says a fact: those whose `covers` name it, else the moment of the lesson it belongs to. */
function saidAt(lessons, facts, factId) {
  const covering = lessons.filter((s) => list(s.covers).includes(factId))
  if (covering.length) return covering
  const lesson = lessonOf(facts, factId)
  const room = lesson ? lessons.find((s) => s.kind === 'exhibit' && s.pathStepId === lesson) || lessons.find((s) => s.pathStepId === lesson) : null
  return room ? [room] : []
}
/** The one step to go back to for a fact: the first moment that says it, else the first step that does. */
const taughtAt = (lessons, facts, factId) => {
  const said = saidAt(lessons, facts, factId)
  return said.find((s) => s.kind === 'exhibit') || said[0] || null
}

/** The words a moment draws on the slate, as compared (its story, its quote, the facts its author wrote on it). */
const drawnWords = (s) => teachText([s.title, s.short, s.headline, s.body, s.whatChanged, s.whyItMattered, s.quote?.text, s.beforeAfter?.before, s.beforeAfter?.after, ...list(s.keyFacts)].filter(Boolean).join(' \n '))
/**
 * Every fact of a course's lessons with the steps that say it to a learner: [{ id, text, lessonId, at: [stepId] }]
 * (version content steps[stepId].facts). A script with coverage (`covers`) names them; one without says only what its
 * moments draw, their own key facts included.
 */
export function courseFacts(content, script) {
  const steps = list(script?.steps).filter((s) => TEACHING.has(s?.kind))
  const covered = steps.some((s) => Array.isArray(s.covers))
  const words = covered ? [] : steps.map((s) => [s.id, drawnWords(s)])
  const facts = Object.entries(content?.steps || {}).flatMap(([lessonId, step]) => list(step?.facts).filter((f) => f?.id && text(f.text)).map((f) => ({
    id: f.id, text: text(f.text), lessonId, at: covered ? steps.filter((s) => list(s.covers).includes(f.id)).map((s) => s.id) : words.filter(([, said]) => said.includes(teachText(f.text))).map(([id]) => id),
  })))
  if (covered) return facts
  return [...facts, ...steps.flatMap((s) => list(s.keyFacts).map((line, i) => ({ id: `${s.id}:${i + 1}`, text: text(line), lessonId: null, at: words.filter(([, said]) => said.includes(teachText(line))).map(([id]) => id) })))].filter((f) => f.text)
}

/**
 * The stops that taught what a question asks: one for each fact it rests on; without facts, the lesson its practice
 * twin would send a learner back to (assessment.mjs teachingStep). [] when nothing taught it.
 */
export function stopsOf(question, { script, facts = [], pathStepId }) {
  const lessons = lessonsBefore(script, pathStepId)
  const stops = uniq(factIdsOf(withoutPool(question)).map((id) => taughtAt(lessons, facts, id)?.id).filter(Boolean))
  if (stops.length) return stops
  const steps = list(script?.steps)
  const era = steps.find((s) => s?.kind === 'eraCheck' && s.pathStepId === pathStepId)
  if (!era) return []
  const asked = { ...withoutPool(question), id: era.id, era: era.era, kind: 'check' }
  const found = teachingStep(steps.map((s) => (s === era ? asked : s)), era.id)
  return found ? [found.stepId] : []
}

// ---- which stops may be named ----------------------------------------------------------------------------------------

// Points are counted in thousandths: the grader rounds a ranking's to three decimals, and sums compare exactly.
const milli = (points) => Math.round((Number(points) || 0) * 1000)
/**
 * The points a question can give, in thousandths, by how its kind is graded (the engine's gradeResponse), in three
 * readings, because which points a board really lets through depends on the board: every value, only those of a whole
 * answer (one item out of place puts another out too), only whole points.
 */
export function pointsOf(type, max) {
  const whole = Array.from({ length: max + 1 }, (_, i) => i * 1000)
  const halves = Array.from({ length: max * 2 + 1 }, (_, i) => i * 500)
  if (type === 'rank') {
    const pairs = (max * (max - 1)) / 2
    const values = pairs ? Array.from({ length: pairs + 1 }, (_, d) => milli(max * (1 - (pairs - d) / pairs))) : [max * 1000]
    return [values, values, values]
  }
  if (type === 'place' || type === 'estimate' || type === 'tree') return [halves, halves, whole]
  if (type === 'order' || type === 'slot') return [whole, max > 1 ? whole.filter((v) => v !== (max - 1) * 1000) : whole, whole]
  return [whole, whole, whole]
}
/** A question whose status is its answer: told it was wrong, a learner has one choice fewer (of two: the answer). */
const TWO_WAYS = new Set(['truefalse', 'single', 'multi'])

/** The stops of a check in the one order they are ever named in: the most questions first, then the order of the course. */
export function stopOrderOf(parts, courseOrder = []) {
  const count = new Map()
  for (const part of parts) for (const id of uniq(list(part.stops))) count.set(id, (count.get(id) || 0) + 1)
  const at = (id) => { const i = courseOrder.indexOf(id); return i < 0 ? Infinity : i }
  return [...count.keys()].sort((a, b) => count.get(b) - count.get(a) || at(a) - at(b) || (a < b ? -1 : 1))
}

const maskOf = (order, stops) => uniq(list(stops)).reduce((mask, id) => (order.includes(id) ? mask | (1 << order.indexOf(id)) : mask), 0)

/** Every way to reach a score: for each list of stops it would name, which questions could be right and which missed. */
function waysTo(parts, order, total, reading) {
  let ways = new Map([['0|0', { sum: 0, mask: 0, right: 0, missed: 0 }]])
  parts.forEach((part, i) => {
    const bit = 2 ** i
    const stops = maskOf(order, part.stops)
    const next = new Map()
    for (const way of ways.values()) {
      for (const value of pointsOf(part.type, part.max)[reading]) {
        const sum = way.sum + value
        if (sum > total) continue
        const right = value >= part.max * 1000
        const mask = right ? way.mask : way.mask | stops
        const key = `${sum}|${mask}`
        const had = next.get(key) || { sum, mask, right: 0, missed: 0 }
        had.right |= way.right | (right ? bit : 0)
        had.missed |= way.missed | (right ? 0 : bit)
        next.set(key, had)
      }
    }
    ways = next
  })
  return [...ways.values()].filter((way) => way.sum === total)
}

/** What a list of ways settles: a question right in all of them, or (one whose status is its answer) missed in all. */
const settled = (parts, ways) => {
  const right = ways.reduce((bits, way) => bits | way.right, 0)
  const missed = ways.reduce((bits, way) => bits | way.missed, 0)
  return parts.map((part, i) => {
    const could = Boolean(right & (2 ** i)), not = Boolean(missed & (2 ** i))
    return could && !not ? 'right' : not && !could && TWO_WAYS.has(part.type) ? 'missed' : ''
  })
}

/**
 * The stops to name after a failed attempt. `parts`, one per question: { type, max, points, stops }. Only the topics of
 * the questions that lost points, unless for this score such a list could settle a question the score alone leaves
 * open; then all of the check's stops, for every attempt with that score, so that the longer list says nothing either.
 * At most three, always picked in the same order. → { stops: [stopId], wide }
 */
export function nameStops(parts, { courseOrder = [], limit = GUIDE_LIMITS.stops } = {}) {
  const order = stopOrderOf(parts, courseOrder).slice(0, 30)
  if (!order.length) return { stops: [], wide: false }
  const total = parts.reduce((sum, part) => sum + milli(part.points), 0)
  const shown = (mask) => order.filter((_, i) => mask & (1 << i)).slice(0, limit)
  const wide = [0, 1, 2].some((reading) => {
    const ways = waysTo(parts, order, total, reading)
    const alone = settled(parts, ways)
    const lists = new Map()
    for (const way of ways) { const key = shown(way.mask).join(' '); (lists.get(key) || lists.set(key, []).get(key)).push(way) }
    return [...lists.values()].some((group) => settled(parts, group).some((told, i) => told && told !== alone[i]))
  })
  const missed = parts.reduce((mask, part) => (milli(part.points) >= part.max * 1000 ? mask : mask | maskOf(order, part.stops)), 0)
  return { stops: wide ? order.slice(0, limit) : shown(missed), wide }
}

// ---- the short practice at a stop -------------------------------------------------------------------------------------

/**
 * One question about a stop: "Which of these does this stop say?", three statements, one said only here and two only at
 * other stops (earlier ones first; an early check has too few of them, so the course's later ones may stand in). All three
 * are true and are taught by the course, so it teaches and tells nothing of the check. Facts the check asks about are used last. `seed` never holds anything about the answers. → { factIds, right } or null (too few facts).
 */
export function practiceAsk({ stopId, pathStepId, script, facts = [], asked = [], seed }) {
  const before = new Set(lessonsBefore(script, pathStepId).map((s) => s.id))
  const here = [], there = []
  for (const fact of facts) {
    if (fact.text.length > GUIDE_LIMITS.statementChars) continue
    const said = list(fact.at)
    if (said.length === 1 && said[0] === stopId) here.push(fact)
    else if (said.length && !said.includes(stopId)) there.push(fact)
  }
  const own = drawnWords(list(script?.steps).find((s) => s?.id === stopId) || {})
  const elsewhere = there.filter((f) => !own.includes(teachText(f.text)) && !here.some((h) => teachText(h.text) === teachText(f.text)))
  const random = seeded(seed)
  const unasked = new Set(asked)
  const first = (pool) => { const order = shuffled(pool, random); return [...order.filter((f) => !unasked.has(f.id)), ...order.filter((f) => unasked.has(f.id))] }
  const right = first(here)[0]
  const others = []
  const early = (f) => f.at.some((id) => before.has(id))
  for (const fact of [...first(elsewhere.filter(early)), ...first(elsewhere.filter((f) => !early(f)))]) if (others.length < GUIDE_LIMITS.statements - 1 && !others.some((o) => teachText(o.text) === teachText(fact.text))) others.push(fact)
  if (!right || others.length < GUIDE_LIMITS.statements - 1) return null
  const factIds = shuffled([right, ...others], random).map((f) => f.id)
  return { factIds, right: factIds.indexOf(right.id) }
}
/** A practice question's statements in words, or null when the course no longer holds one of them. */
export function askWords(ask, facts) {
  const said = list(ask?.factIds).map((id) => list(facts).find((f) => f.id === id)?.text)
  return said.length && said.every(Boolean) ? said : null
}

/**
 * The review a failed attempt is kept with. `questions` are the ones that attempt asked; `graded` its perQuestion in the
 * same order (null when the two can't be matched: then every graded part stands for itself, by its board's own words).
 */
export function reviewOf({ graded, questions, script, facts, pathStepId, courseOrder, seed }) {
  const parts = list(graded).map((q, i) => ({ type: q.type, max: q.max, points: q.points, stops: stopsOf(questions[i] || {}, { script, facts, pathStepId }) }))
  const { stops, wide } = nameStops(parts, { courseOrder })
  const asked = uniq(questions.flatMap((q) => [q, ...list(q?.alternates)]).flatMap((q) => factIdsOf(q || {})))
  return { v: 1, ...(wide && { wide: true }), stops: stops.map((stopId) => ({ stopId, ask: practiceAsk({ stopId, pathStepId, script, facts, asked, seed: `${seed}:${stopId}` }) })), done: {} }
}

/** The stops of a review a learner still has to look at: only those the version they play still has. */
export const reviewLeft = (review, script) => {
  const known = new Set(list(script?.steps).map((s) => s?.id))
  return list(review?.stops).filter((stop) => known.has(stop.stopId) && !review.done?.[stop.stopId])
}
export const stopTitle = (script, stopId) => { const s = list(script?.steps).find((step) => step?.id === stopId); return s?.title || s?.headline || 'the lesson' }

// ---- what an attempt asks --------------------------------------------------------------------------------------------

/** Which of its questions each place of a check asks in attempt n: 0 the first, 1 its first other question, and so on. */
export const formFor = (questions, attempt) => list(questions).map((q) => (Math.max(1, attempt) - 1) % (1 + list(q?.alternates).length))
export const questionAt = (question, pick) => (pick > 0 ? { ...question.alternates[pick - 1] } : withoutPool(question || {}))

const WORDS = new Set(['label', 'title', 'prompt', 'note', 'text', 'caption', 'callout', 'explain', 'sentence'])
/**
 * A board whose card ids are its own. Another question's answer sheet must never be read as this one's: an old page, a
 * second tab or an agent that answers the question it still shows names cards this board does not have.
 */
function ownIds(value, ids, mark, key = '') {
  if (typeof value === 'string') return ids.has(value) && !WORDS.has(key) ? value + mark : value
  if (Array.isArray(value)) return value.map((item) => ownIds(item, ids, mark, key))
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [ids.has(k) ? k + mark : k, ownIds(v, ids, mark, k)]))
  return value
}

/**
 * A badge check's board as an attempt asks it: the course slate's own component, or one made from the question its author
 * wrote for this place (its answer and its reason stay here). `index`: the board's place in its check group, or null for
 * a check that is one board. `picks` from formFor.
 */
export function componentForm(component, { step, checks = new Map(), questions, picks, index = null }) {
  const own = index === null ? picks : [picks[index] || 0]
  if (!own.some((pick) => pick > 0)) return component
  const asked = questions.map((q, i) => questionAt(q, picks[i] || 0))
  const built = index === null ? STATION_BUILDERS.eraCheck({ ...step, questions: asked }, { checks }) : groupMembers({ ...step, questions: asked }, checks)[index].build({ checks })
  const mark = `-v${own.join('-')}`
  const ids = new Set(list(built.model.cards).map((card) => card.id))
  const model = ownIds(built.model, ids, mark)
  if (component.model?.appearance) model.appearance = component.model.appearance
  return { ...component, model, keys: ownIds(built.keys, ids, mark), release: built.release || null, form: own.join('-'), prompt: index === null ? null : text(asked[index].prompt) }
}
/** The cards an answer names, whatever its shape. */
export function namedCards(answer) {
  const raw = answer && typeof answer === 'object' ? answer : {}
  return uniq([
    ...list(Array.isArray(raw) ? raw : raw.placements).map((p) => p?.cardId), ...Object.keys(raw.at || {}), ...list(raw.order), ...Object.keys(raw.parent || {}),
  ].filter((id) => typeof id === 'string'))
}

/**
 * Each question's choices in the order attempt n shows them: { [qid]: [laneId] }, for a board of choices; the ids stay,
 * so nothing about the grade changes. Each later attempt shows another order than the last (the first: course-cards.mjs firstOrder).
 */
export function laneOrder(model, attempt, seed) {
  const typeOf = new Map(list(model?.behaviour?.rules).filter((r) => r.kind === 'answer').flatMap((r) => list(r.questions)).map((q) => [q.qid, q.type]))
  const out = {}
  for (const stage of list(model?.quiz?.questions)) {
    if (!FREE_CHOICES.has(typeOf.get(stage.qid)) || list(stage.lanes).length < 2) continue
    let last = [...stage.lanes]
    for (let n = 2; n <= Math.min(attempt, 200); n += 1) {
      const next = shuffled(stage.lanes, seeded(`${seed}:${stage.qid}:${n}`))
      last = next.join() === last.join() ? [...next.slice(1), next[0]] : next
    }
    out[stage.qid] = last
  }
  return out
}

// ---- the author's other questions --------------------------------------------------------------------------------------

/**
 * What is wrong with a check question's other questions (`alternates`, optional: a list of whole questions of the same
 * kind, about facts the first one rests on), or []. The next attempt asks one of them in its place.
 */
export function poolProblems(question, where) {
  if (question?.alternates === undefined) return []
  const out = []
  if (!Array.isArray(question.alternates) || question.alternates.length < 1 || question.alternates.length > GUIDE_LIMITS.alternates) return [`${where}: alternates is a list of 1 to ${GUIDE_LIMITS.alternates} questions.`]
  const facts = factIdsOf(withoutPool(question))
  const cites = list(question.cites)
  question.alternates.forEach((other, i) => {
    const at = `${where}, its question ${i + 2}`
    if (!other || typeof other !== 'object' || other.type !== question.type) { out.push(`${at}: another question for the same place is of the same kind (${question.type}).`); return }
    if (other.alternates !== undefined) out.push(`${at}: another question has none of its own.`)
    const own = factIdsOf(other)
    if (facts.length ? !own.length || own.some((id) => !facts.includes(id)) : cites.length > 0 && !list(other.cites).some((url) => cites.includes(url))) out.push(`${at}: it asks about what the first one asks about (the same facts or sources).`)
    if (Object.hasOwn(GROUP_TYPES, String(other.type))) groupQuestionProblems(other, at, (_code, message) => out.push(message))
    if (out.length) return
    try {
      const { model } = groupMembers({ id: 'check', kind: 'eraCheck', title: 'Check', questions: [other] }, new Map())[0].build({ checks: new Map() })
      // as the player draws it: a column's words are its question's there, and the engine refuses some (< and > among them)
      validateWorkshop(answerStage(model))
    } catch (error) { out.push(`${at}: ${error?.message || 'it does not make a board.'}`) }
  })
  return out
}

// ---- after a pass -----------------------------------------------------------------------------------------------------

const labelsOf = (model) => new Map([...list(model?.lanes), ...list(model?.cards), ...list(model?.nest?.nodes)].map((item) => [item?.id, text(item?.label)]))
const laneWord = (model, stage, laneId) => (stage?.labels ? stage.labels[stage.lanes.indexOf(laneId)] : null) || labelsOf(model).get(laneId) || ''

/** A right answer in words, one line per part of it. Server only, and only ever asked for after a pass. */
export function rightWords(component, qid) {
  const model = component.model
  const rule = list(model?.behaviour?.rules).filter((r) => r.kind === 'answer').flatMap((r) => list(r.questions)).find((q) => q.qid === qid)
  const key = rule && component.keys?.[rule.keyRef]
  if (!key) return []
  const stage = list(model.quiz?.questions).find((q) => q.qid === qid)
  const labels = labelsOf(model)
  const name = (id) => labels.get(id) || ''
  if (key.lane) return [laneWord(model, stage, key.lane)]
  if (Array.isArray(key.lanes)) return key.lanes.map((lane) => laneWord(model, stage, lane))
  if (Array.isArray(key.order)) return key.order.map((id, i) => `${i + 1}. ${name(id)}`)
  if (key.pairs) return Object.entries(key.pairs).map(([card, lane]) => `${name(card)}: ${laneWord(model, stage, lane)}`)
  if (key.at) return Object.entries(key.at).sort((a, b) => a[1] - b[1]).map(([card, at]) => `${name(card)}: ${axisText(model, at)}`)
  if (key.value !== undefined) return [axisText(model, key.value)]
  if (key.parent) return Object.entries(key.parent).map(([card, parent]) => `${name(card)}: ${name(parent)}`)
  if (key.slot) return Object.entries(key.slot).map(([lane, card]) => `${name(lane)}: ${name(card)}`)
  return []
}
/** The learner's own answer to one question in the same words, or [] (nothing kept, or nothing placed). */
export function ownWords(component, qid, response) {
  const model = component.model
  const stage = list(model?.quiz?.questions).find((q) => q.qid === qid)
  const labels = labelsOf(model)
  const name = (id) => labels.get(id) || ''
  const rule = list(model?.behaviour?.rules).filter((r) => r.kind === 'answer').flatMap((r) => list(r.questions)).find((q) => q.qid === qid)
  if (response?.t === 'placements') {
    const mine = response.placements.filter((p) => (stage ? stage.cards.includes(p.cardId) : true))
    if (rule?.type === 'match') return mine.map((p) => `${name(p.cardId)}: ${laneWord(model, stage, p.laneId)}`)
    if (rule?.type === 'order' || rule?.type === 'slot') return mine.map((p) => `${laneWord(model, stage, p.laneId)}: ${name(p.cardId)}`)
    return mine.map((p) => laneWord(model, stage, p.laneId))
  }
  if (response?.t === 'values') return Object.entries(response.at).map(([card, at]) => (rule?.type === 'estimate' ? axisText(model, at) : `${name(card)}: ${axisText(model, at)}`))
  if (response?.t === 'ranges') return Object.values(response.at).map(([lo, hi]) => `${axisText(model, lo)} to ${axisText(model, hi)}`)
  if (response?.t === 'order') return response.order.map((id, i) => `${i + 1}. ${name(id)}`)
  if (response?.t === 'parents') return Object.entries(response.parent).filter(([, parent]) => parent).map(([card, parent]) => `${name(card)}: ${name(parent)}`)
  return []
}
