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
// A graded component is graded here against its keys (the engine's gradeQuiz). What a learner is given once they
// answer (the reveal text, a question's explanation) is released by releaseFor() and only then: never with the board,
// never before their answer. A tally (polls, scales) is counted by tallyOf() from everyone's rows as numbers by column,
// never who.
import { forClient } from '../../imports/api/common/learn/course-compile.mjs'
import { LearnError } from './keys.mjs'

const fail = (status, code, message, details) => new LearnError(status, code, message, details)
const COMPONENT_ID = /^[A-Za-z0-9][A-Za-z0-9_:.-]{0,127}$/
// The script kind a compiled component stands for (STATION_KINDS in course-compile.mjs, read backwards).
const SCRIPT_KIND = Object.freeze({ 'quick-poll': 'poll', 'confidence-scale': 'confidence', predict: 'predict', reflect: 'reflect', 'graded-sort': 'sort' })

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

/**
 * Every component of a compiled course, by its id: where it is (slate, stop), what it is (catalog kind, the script kind
 * it stands for), its board (the model a learner answers on) and, server side, its keys and what it releases.
 */
export function componentsOf(content, secrets = {}) {
  const out = new Map()
  for (const slate of content?.slates || []) {
    for (const board of slate.boards || []) {
      // the finale's "Was this worth your time?" (course-compile.mjs RATING_STATION) is a scale whose answer is a rating
      const kind = board.role === 'rating' ? 'rating' : board.kind === 'quiz' ? (board.role === 'era-check' ? 'eraCheck' : 'check') : (SCRIPT_KIND[board.kind] || board.kind)
      out.set(board.id, {
        id: board.id, slate: slate.key, stepId: board.stepId, component: board.kind, role: board.role || null, kind, need: board.need || 'answered',
        interactionId: board.interactionId || null, pathStepId: board.pathStepId || null, model: board.model,
        reveal: ruleOf(board.model, 'reveal')?.notes || (board.reveal?.note ? [board.reveal.note] : []),
        tally: ruleOf(board.model, 'tally')?.show || null,
        write: ruleOf(board.model, 'write'),
        keys: secrets?.keys?.[slate.key]?.[board.id] || null,
        release: secrets?.releases?.[board.id] || null,
      })
    }
  }
  return out
}

/** The kinds that take a key and are graded on the server. */
export const graded = (component) => Boolean(component?.model?.quiz && ruleOf(component.model, 'answer'))

/**
 * A learner's answer to a component as the server keeps it, or throws invalid_request. A board of chips takes
 * { placements: [{ cardId, laneId, index? }] } (read against the board by the engine's readPlacements); a reflect board
 * takes { text } (one line of plain words, cut to its write rule's room).
 */
export function readComponentAnswer(component, answer, { read }) {
  const bad = (message) => fail(400, 'invalid_request', message)
  if (component.write) {
    const raw = typeof answer === 'string' ? answer : answer?.text
    // eslint-disable-next-line no-control-regex
    const words = typeof raw === 'string' ? raw.replace(/[\u0000-\u0008\u000b-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim() : ''
    if (!words) throw bad('Write a few words, or skip this one.')
    return { text: Array.from(words).slice(0, component.write.maxChars || 600).join('').trimEnd() }
  }
  const quiz = component.model?.quiz
  if (!quiz) throw bad('This component takes no answer.')
  const list = Array.isArray(answer?.placements) ? answer.placements : null
  if (!list) throw bad('Move your chip into a column to answer.')
  let placements
  try { placements = read(component.model, list) } catch (error) { throw bad(error?.message || 'That answer does not fit this component.') }
  const out = placements.filter((p) => p.laneId !== quiz.tray)
  if (!out.length) throw bad('Move your chip out of the tray to answer.')
  // a component with one question and one chip (a poll, a scale, a prediction, a single check) takes one column
  return { placements: out }
}

/**
 * The answer in the words the course's results already read (course-script.mjs resultsSummary): a poll or prediction
 * the chosen column's index, a scale its point (1 up), a check its index (a multi check its indexes), a reflection its
 * words. Columns c1, c2 ... are the choices in order (course-compile.mjs choiceLanes).
 */
export function legacyAnswer(component, clean) {
  if (clean?.text !== undefined) return clean.text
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
 * Grade a learner's placements on a graded component against its keys (the engine's gradeQuiz). → { score, max,
 * percent, perQuestion } or throws no_key when the course keeps no answers for it.
 */
export function gradeComponent(component, clean, { quiz }) {
  if (!graded(component)) return null
  if (!component.keys) throw fail(409, 'no_key', 'This question can’t be graded just now. Try again later.')
  const out = quiz(component.model, clean.placements, component.keys)
  const percent = out.max ? Math.round((out.score / out.max) * 100) : 0
  return { score: out.score, max: out.max, percent, perQuestion: out.perQuestion || [] }
}

/**
 * What the learner is given once they have answered (never before): a prediction's reveal text with the notes it is
 * drawn into (the board's reveal rule), and each graded question's explanation. `answered` false gives nothing.
 */
export function releaseFor(component, { answered = false, perQuestion = null } = {}) {
  if (!answered || !component?.release) return null
  const out = {}
  const reveal = component.release.reveal
  if (reveal) out.reveal = { text: String(reveal), notes: [...component.reveal] }
  const explain = component.release.explain
  if (explain) {
    // an explanation is said for a question once it is graded (every question of a graded answer is)
    const qids = Array.isArray(perQuestion) ? perQuestion.map((q) => q.qid) : Object.keys(explain)
    const said = Object.fromEntries(qids.filter((qid) => explain[qid]).map((qid) => [qid, String(explain[qid])]))
    if (Object.keys(said).length) out.explain = said
  }
  return Object.keys(out).length ? out : null
}

/**
 * The class's counts for a tallied component: how many learners' answers sit in each answer column, and the total.
 * Numbers only: no row's learner, answer time or anything else leaves this function.
 */
export function tallyOf(component, rows) {
  const quiz = component.model?.quiz
  const counts = {}
  for (const lane of component.model?.lanes || []) if (lane.id !== quiz?.tray) counts[lane.id] = 0
  let total = 0
  for (const row of rows || []) {
    const lanes = new Set((row?.placements || []).map((p) => p.laneId).filter((id) => id in counts))
    if (!lanes.size) continue
    total += 1
    for (const id of lanes) counts[id] += 1
  }
  return { counts, total }
}

/** Whether this person may see a component's tally now: its rule's show, their answer, whether they are its host. */
export function maySeeTally(component, { answered = false, host = false } = {}) {
  if (!component.tally) return false
  if (component.tally === 'always') return true
  if (component.tally === 'host') return host
  return answered || host
}
