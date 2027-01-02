// What a course badge rests on (Slatebox Learn, owner 2026-12-08: "these badges should mean something"). Pure: the
// server's grading (server/learn/enrollments.mjs), the certificates (certificates.mjs), the course player's strip
// (CheckBar, useComponentTaking) and the tests read it.
//
// A course has two kinds of graded questions:
//   PRACTICE     every question inside a lesson (a check, a timeline, a ranking, a tree, a flow on its own). Unlimited
//                tries, never counted toward the badge. Each wrong try brings the next hint (practiceHint): a nudge,
//                then the stop that taught it (with Review, which flies the camera there and back), then which of the
//                learner's pieces are right.
//   ASSESSMENT   the knowledge checks the badge rests on: each era check (one board, or a check group of one board per
//                question: the "Question 2 of 3" strip). No hints. Graded only once the whole check is submitted, and
//                then only the score is said (never which piece is right) until it is passed. A pass mark (default
//                80%), at most ATTEMPTS attempts (default 3), then a cool-off (default 24 hours) before the next
//                attempts open. The server counts the attempts (learnAttempts) and refuses an answer during the
//                cool-off; the browser never decides.
//
// Open Badges 3.0 leaves the assessment to the issuer: it requires no attempt limit and no cool-off. What makes a badge
// mean something is that these rules are kept and stated inside the credential (achievement.criteria.narrative), with
// each check's pass mark (ResultDescription.requiredValue) and the holder's result, the attempt that passed and its date
// (Result, evidence). assessmentNarrative writes that statement.

// (no import of course-model.mjs: the check strip reads this file, and the course model stays out of the first load;
// the pass mark is course-model.mjs DEFAULT_PASS_MARK, and percentOf its own rule)
const percentOf = (score, max) => (Number.isFinite(score) && Number.isFinite(max) && max > 0 ? Math.round((score / max) * 100) : 0)

export const ASSESSMENT_DEFAULTS = Object.freeze({ passMark: 80, attempts: 3, coolOffHours: 24 })
/** What an author may set (course.completion.attempts, coolOffHours): at least one attempt, a cool-off up to a week. */
export const ASSESSMENT_LIMITS = Object.freeze({ attempts: Object.freeze([1, 10]), coolOffHours: Object.freeze([0, 168]) })
const HOUR = 3_600_000

const within = (value, [low, high]) => Number.isInteger(value) && value >= low && value <= high

/**
 * The rules one badge check is held to: its pass mark (the step's, else the course's), the attempts in a window and the
 * cool-off after them (the course's completion, else the defaults). `course` is the course record (its completion),
 * `step` the path step of the check.
 */
export function assessmentPolicy(course = null, step = null) {
  const completion = course?.completion || {}
  const passMark = Number.isInteger(step?.passMark) ? step.passMark : Number.isInteger(completion.passMark) ? completion.passMark : ASSESSMENT_DEFAULTS.passMark
  const attempts = within(completion.attempts, ASSESSMENT_LIMITS.attempts) ? completion.attempts : ASSESSMENT_DEFAULTS.attempts
  const coolOffHours = within(completion.coolOffHours, ASSESSMENT_LIMITS.coolOffHours) ? completion.coolOffHours : ASSESSMENT_DEFAULTS.coolOffHours
  return { passMark, attempts, coolOffHours, coolOffMs: coolOffHours * HOUR }
}

/**
 * Whether a course component is one of the badge's checks (server side: componentsOf's record; in the browser: the
 * board's spec). An era check's board, or a board of a check group, carries the role 'era-check'; the server's record
 * names the path step it counts for.
 */
export const isAssessment = (component) => Boolean(component && component.role === 'era-check')

const time = (value) => (value ? new Date(value).getTime() : NaN)
const passes = (doc, passMark) => percentOf(doc?.score, doc?.max) >= passMark

/**
 * Where a learner stands on one badge check, from their attempts at it (learnAttempts docs) and its rules, at `now`:
 *   passed    an attempt they answered whole themselves passed (from then on, answering again is practice)
 *   agent     { percent, attempt } while it is not passed and the last attempt, one an agent answered in, reached the
 *             pass mark: their own attempt is open
 *   used      attempts counted in the window now open
 *   of        attempts a window allows
 *   left      attempts left in it (0 during a cool-off)
 *   retryAt   when the next window opens (ISO), while in a cool-off; else null
 *   locked    in a cool-off now
 *   attempt   the number the next attempt will have (every submitted attempt counts toward it)
 *   best      the best percent so far, or null
 * Only attempts the server counted (`counted`, stamped when graded under these rules) use up a window: attempts from
 * before the rules, and answers after a pass, never lock anyone out. Every attempt counts, whoever made it (an agent
 * answering for its person uses the person's attempts, so no agent can practice on a badge check for them), but only
 * the person's own passes the check.
 */
export function attemptWindow(docs = [], policy = assessmentPolicy(), now = Date.now()) {
  const { submitted, valid, agents, used: usedThen, lockedUntil: lockedThen } = replay(docs, policy)
  let used = usedThen
  let lockedUntil = lockedThen
  if (lockedUntil !== null && now >= lockedUntil) { used = 0; lockedUntil = null }
  const passed = valid.size > 0
  const locked = !passed && lockedUntil !== null
  const last = submitted.reduce((top, doc) => (!top || (time(doc.submittedAt) || 0) >= (time(top.submittedAt) || 0) ? doc : top), null)
  const agent = !passed && last && agents.has(last._id ?? last) ? { percent: percentOf(last.score, last.max), attempt: submitted.length } : null
  const best = submitted.length ? Math.max(...submitted.map((doc) => percentOf(doc.score, doc.max))) : null
  return {
    passed, used, of: policy.attempts, left: locked ? 0 : Math.max(0, policy.attempts - used), locked,
    retryAt: locked ? new Date(lockedUntil).toISOString() : null, attempt: submitted.length + 1, best,
    passMark: policy.passMark, coolOffHours: policy.coolOffHours, ...(agent && { agent }),
  }
}

/**
 * The learner's attempts replayed in the order they were submitted, under the rules: which passes count for the badge
 * (`valid`, attempt ids), which reached the pass mark with an agent's answers in them (`agents`: they pass nothing, and
 * leave the person an attempt of their own), the attempts used in the last window and when its cool-off ends. A counted attempt submitted
 * while a cool-off was running (two tabs submitting at once, or a guest's attempts brought into an account that was in
 * its cool-off then: claimGuest) uses up nothing and never passes the check. An attempt from before the rules (no
 * `counted`) that passed still passes, so no earlier pass is taken away.
 */
function replay(docs, policy) {
  const submitted = (Array.isArray(docs) ? docs : []).filter((doc) => doc?.state === 'submitted')
  const valid = new Set()
  const agents = new Set()
  const pass = (doc) => (doc.via === 'agent' ? agents : valid).add(doc._id ?? doc)
  for (const doc of submitted) if (doc.counted !== true && passes(doc, policy.passMark)) pass(doc)
  const counted = submitted.filter((doc) => doc.counted === true && Number.isFinite(time(doc.submittedAt))).sort((a, b) => time(a.submittedAt) - time(b.submittedAt))
  let used = 0
  let lockedUntil = null
  for (const doc of counted) {
    const at = time(doc.submittedAt)
    if (lockedUntil !== null) {
      if (at < lockedUntil) continue // made during a cool-off: void
      used = 0
      lockedUntil = null
    }
    used += 1
    if (passes(doc, policy.passMark)) {
      pass(doc)
      if (doc.via === 'agent') used = Math.min(used, policy.attempts - 1)
    } else if (used >= policy.attempts) lockedUntil = at + policy.coolOffMs
  }
  return { submitted, valid, agents, used, lockedUntil }
}

/**
 * Whether one attempt passed a badge check within its rules (attemptWindow's replay): what the certificate and the
 * learner's progress accept. `docs` are all the learner's attempts at the check. agents: true also names the ones an
 * agent answered in (kept as the best score, marked as an agent's).
 */
export function passedWithinRules(docs = [], policy = assessmentPolicy(), { agents: also = false } = {}) {
  const { valid, agents } = replay(docs, policy)
  return (doc) => valid.has(doc?._id ?? doc) || (also && agents.has(doc?._id ?? doc))
}

/** What the browser is told of a window (learn.respond, learn.course): never anything about the answers. */
export const assessmentView = (win) => (win ? {
  passed: win.passed, used: win.used, of: win.of, left: win.left, locked: win.locked, retryAt: win.retryAt, passMark: win.passMark, coolOffHours: win.coolOffHours,
  attempt: win.attempt, ...(win.agent && { agent: win.agent }),
} : null)

/** What is said of a check whose last attempt an agent answered in, and which reached the pass mark (view.agent). */
export const agentWords = (agent) => `An agent answered this check: ${agent.percent}%. Take it yourself for the badge.`

const plural = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** How long until `retryAt`, in words: "in 23 hours", "in 40 minutes", "in a moment". */
export function untilWords(retryAt, now = Date.now()) {
  const ms = time(retryAt) - now
  if (!Number.isFinite(ms) || ms <= 60_000) return 'in a moment'
  const minutes = Math.ceil(ms / 60_000)
  if (minutes < 60) return `in ${plural(minutes, 'minute')}`
  const hours = Math.ceil(minutes / 60)
  return `in ${plural(hours, 'hour')}`
}

/** The clock time the next attempt opens, as this browser says times ("Dec 9, 11:05 AM"), or '' without one. */
export function retryClock(retryAt, locale = undefined) {
  const at = time(retryAt)
  if (!Number.isFinite(at)) return ''
  try {
    return new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }).format(new Date(at))
  } catch { return new Date(at).toISOString().slice(0, 16).replace('T', ' ') }
}

/**
 * What a badge check's strip says about its attempts (CheckBar's second line), from the server's window (assessmentView)
 * and the group just graded ({ percent, passed }, when it was). Words for a person, never a count of right pieces:
 *   before any try   "Badge check: no hints, 3 attempts, pass mark 80%."
 *   mid-attempt      "Badge check: attempt 2 of 3, pass mark 80%."
 *   just failed      "Not passed: 50%. You need 80%. 2 attempts left. Review the lessons, then start attempt 2."
 *   cool-off         "Not passed: 50%. You have used all 3 attempts. Your next attempt opens in 23 hours (Dec 9, 11:05 AM)."
 *   an agent's       "An agent answered this check: 90%. Take it yourself for the badge. 2 attempts left."
 *   passed           "Passed: 90%. The badge counts this check."
 */
export function assessmentWords(shown, { graded = null, now = Date.now(), clock = retryClock } = {}) {
  if (!shown) return ''
  // a window not heard from the server yet (a course opened before it said one) reads as a first attempt by the defaults
  const view = { passed: false, used: 0, of: ASSESSMENT_DEFAULTS.attempts, locked: false, passMark: ASSESSMENT_DEFAULTS.passMark, ...shown }
  if (!Number.isFinite(view.left)) view.left = Math.max(0, view.of - view.used)
  const mark = `pass mark ${view.passMark}%`
  if (view.passed || graded?.passed) return `Passed${graded ? `: ${graded.percent}%` : ''}. The badge counts this check.`
  if (view.agent && graded && !view.locked) return `${agentWords(view.agent)} ${plural(view.left, 'attempt')} left.`
  const score = graded && Number.isFinite(graded.percent) ? `Not passed: ${graded.percent}%. You need ${view.passMark}%. ` : ''
  if (view.locked) {
    const when = clock(view.retryAt)
    return `${score}You have used all ${plural(view.of, 'attempt')}. Your next attempt opens ${untilWords(view.retryAt, now)}${when ? ` (${when})` : ''}.`
  }
  if (graded) return `${score}${plural(view.left, 'attempt')} left. Review the lessons, then start attempt ${view.used + 1}.`
  if (!view.used) return `Badge check: no hints, ${plural(view.of, 'attempt')}, ${mark}.`
  return `Badge check: attempt ${view.used + 1} of ${view.of}, ${mark}.`
}

/** The button that opens an answered question again: a badge check not graded yet lets the answer be changed. */
export const againWord = (assessment, correct = null) => (assessment && correct == null ? 'Change answer' : 'Try again')

/**
 * A badge check's attempt as graded whole: its check group's score once every board is answered, or an era check board's
 * own once submitted. → { percent, passed } or null while nothing is graded.
 */
export function assessmentVerdict(attempt) {
  if (attempt?.state !== 'submitted') return null
  // (a passed group read back from the server says only that it passed, and its score: never this one question's own)
  const g = attempt.group
  if ((g?.complete || g?.passed === true) && Number.isFinite(g.percent)) return { percent: g.percent, passed: g.passed === true }
  if (Number.isFinite(attempt.score) && Number.isFinite(attempt.max) && attempt.max > 0) return { percent: Math.round((attempt.score / attempt.max) * 100), passed: attempt.correct === true }
  return null
}

/** The button that opens the next attempt after a failed one (a check group starts again from nothing). */
export const nextAttemptWord = (view) => `Start attempt ${(view?.used ?? 0) + 1}`

// ---- practice hints --------------------------------------------------------------------------------------------

/**
 * The nudge a practice question gives on its first wrong try when its author wrote none (script step `hint`), by how
 * the board is answered (component-taking.mjs answerShape) and the question's type. Never the answer.
 */
export const DEFAULT_NUDGES = Object.freeze({
  single: 'Rule out the answers you are sure are wrong, then choose between the rest.',
  truefalse: 'Read the statement word by word: one word can make it false.',
  multi: 'More than one answer may fit. Judge each answer on its own.',
  order: 'Place the one you are surest of first, then fit the others around it.',
  match: 'Start with the pair you are surest of; fewer choices are left for the rest.',
  values: 'Place the moment you are surest of first, then put the others before or after it.',
  ranges: 'Think about the scale first: tens, thousands or millions?',
  order2: 'Find what comes first and what comes last; the middle follows.',
  parents: 'Start with the cards that clearly belong together.',
  slots: 'Follow the flow from start to end: what has to happen first?',
  any: 'Look at the question again: which words in it matter most?',
})

/** The hint level a practice question is at after `wrongs` wrong tries: 0 (none yet) to 3. */
export const hintLevel = (wrongs) => Math.max(0, Math.min(3, Math.floor(Number(wrongs) || 0)))

/**
 * The hint a practice question shows after `wrongs` wrong tries:
 *   1  a nudge: the author's hint, else DEFAULT_NUDGES for how it is answered
 *   2  the stop that taught it: "Review “<title>”: it covers this."
 *   3  which of the learner's pieces are right (showRight: the board draws its rings); one answer to choose has no
 *      right piece to show while it is wrong, so the second hint stays
 * Review (review: the teaching stop's id) is offered from the first wrong try. → { level, text, review, showRight }
 * or null before the first wrong try. `teaching` is { stopId, title } (teachingStop), or null.
 */
export function practiceHint({ wrongs = 0, hint = null, shape = 'any', teaching = null } = {}) {
  const level = hintLevel(wrongs)
  if (!level) return null
  const nudge = (typeof hint === 'string' && hint.trim()) || DEFAULT_NUDGES[shape] || DEFAULT_NUDGES.any
  // Review (fly to the stop that taught it, and back) is offered from the first wrong try; the second names that stop
  const review = teaching?.stopId || null
  if (level === 1) return { level, text: `Hint: ${nudge}`, review, showRight: false }
  if (shape === 'multi' && level === 3) return { level, text: 'Hint: the answers marked “Right” are right. Change the others.', review, showRight: true }
  if (level === 2 || shape === 'single' || shape === 'truefalse') return { level, text: review ? `Hint: review “${teaching.title || 'the lesson'}”: it covers this.` : `Hint: ${nudge}`, review, showRight: level === 3 }
  return { level, text: 'Hint: the pieces ringed green are right. Move the others.', review, showRight: true }
}

/** The hint's key for how a board is answered: its answer shape, or a column board's question type. */
export function hintShape({ shape = 'placements', type = null } = {}) {
  if (shape === 'order') return 'order2'
  if (shape && shape !== 'placements') return shape
  return type && DEFAULT_NUDGES[type] ? type : 'any'
}

const TEACHING_KINDS = new Set(['exhibit', 'chapter', 'artifact', 'video'])

const STOP_WORDS = new Set(['which', 'what', 'when', 'where', 'that', 'this', 'with', 'from', 'into', 'their', 'there', 'about', 'first', 'came', 'most', 'more', 'than', 'they', 'were', 'have', 'been', 'does', 'your', 'place', 'order', 'drag', 'each'])
const wordsOf = (...texts) => new Set(texts.flat().filter((t) => typeof t === 'string').join(' ').toLowerCase().match(/[a-z0-9][a-z0-9-]{3,}/g)?.filter((w) => !STOP_WORDS.has(w)) || [])
const questionWords = (q) => wordsOf(q.prompt, q.title, q.question?.prompt, q.question?.choices, q.choices, q.items, (q.chips || []).map((c) => c?.label))
const lessonWords = (s) => wordsOf(s.title, s.headline, s.whatChanged, s.whyItMattered, s.body, s.kicker, s.artifact?.title, (s.artifacts || []).map((a) => a?.title))

/**
 * The stop that taught what a question asks (Review flies there and back): the step before it whose artifact the
 * question cites (a public course cites on every check), else the lesson of the fact it tests (factId), else the lesson
 * step before it in its own era that shares the
 * most words with the question (its prompt and choices; the nearest wins a tie), else the nearest before it at all.
 * → { stepId, title } or null. `steps` the script's steps, `stepId` the question's.
 */
export function teachingStep(steps = [], stepId) {
  const list = Array.isArray(steps) ? steps : []
  const at = list.findIndex((s) => s?.id === stepId)
  if (at <= 0) return null
  const question = list[at]
  const before = list.slice(0, at).reverse().filter((s) => TEACHING_KINDS.has(s?.kind))
  const urls = new Set(Array.isArray(question.cites) ? question.cites : [])
  const cites = (s) => [...(s.artifacts || []), ...(s.artifact ? [s.artifact] : [])].some((a) => a && urls.has(a.url))
  const asked = questionWords(question)
  const inEra = before.filter((s) => s.era && s.era === question.era)
  const overlap = (s) => [...lessonWords(s)].filter((w) => asked.has(w)).length
  const best = inEra.reduce((top, s) => (overlap(s) > (top ? overlap(top) : 0) ? s : top), null)
  // the fact a question tests names the lesson it comes from (course-build.mjs factId '<path step>-f<n>')
  const room = /^([A-Za-z0-9_-]+?)-f\d+$/.exec(String(question.factId || ''))?.[1] || null
  // (its moment, the exhibit, before a paper read beside it)
  const ofFact = room ? before.filter((s) => s.pathStepId === room) : []
  const byFact = ofFact.find((s) => s.kind === 'exhibit') || ofFact[0] || null
  const found = (urls.size && before.find(cites)) || byFact || best || inEra[0] || before[0] || null
  return found ? { stepId: found.id, title: found.title || found.headline || '' } : null
}

// ---- assessments, shuffled ---------------------------------------------------------------------------------------

/** A small seeded random (mulberry32), so an attempt's order is the same on every redraw. */
export function seeded(seed) {
  let h = 2166136261
  for (const ch of String(seed)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619)
  let a = h >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/**
 * A badge check's chips in a new order for each attempt (`seed`: the learner's attempt), where the board allows it: a
 * board of columns, whose chips wait in its tray. Grading reads chips by id, so the order changes nothing but what a
 * learner can memorize. Every other board, and a board with no tray, is returned as it is.
 */
export function shuffledForAttempt(model, seed) {
  const tray = model?.quiz?.tray
  if (!tray || !Array.isArray(model.cards) || seed === undefined || seed === null) return model
  const waiting = model.cards.filter((card) => card.laneId === tray)
  if (waiting.length < 2) return model
  const random = seeded(seed)
  const order = [...waiting]
  for (let i = order.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]]
  }
  let k = 0
  return { ...model, cards: model.cards.map((card) => (card.laneId === tray ? order[k++] : card)) }
}

// ---- the credential's statement ------------------------------------------------------------------------------------

/**
 * The badge's criteria as the credential states them (OB 3.0 achievement.criteria.narrative): the author's own
 * criteria, then the rules every check was held to, so anyone reading the badge can see what it took. `checks` are the
 * certificate's checks ({ title, passMark, attempts, coolOffHours }); `said` what is told between attempts (certificates.mjs).
 */
export function assessmentNarrative({ criteria = '', checks = [], said = 'Badge checks give no hints and say only the score until they are passed.' } = {}) {
  const own = String(criteria || '').trim() || 'Finished every required step of the course and passed its knowledge checks.'
  const list = (Array.isArray(checks) ? checks : []).filter(Boolean)
  if (!list.length) return own
  const marks = [...new Set(list.map((c) => c.passMark).filter(Number.isFinite))]
  const tries = [...new Set(list.map((c) => c.attempts).filter(Number.isFinite))]
  const waits = [...new Set(list.map((c) => c.coolOffHours).filter(Number.isFinite))]
  const markText = marks.length === 1 ? `${marks[0]}% or more` : 'its pass mark or more'
  const rules = [
    `Each of the ${plural(list.length, 'knowledge check')} was passed at ${markText}, graded on the server.`,
    said,
    tries.length === 1 && waits.length === 1 ? `At most ${plural(tries[0], 'attempt')}, then a ${waits[0]}-hour wait before the next attempts.` : 'Attempts are limited, with a wait after the last one.',
    'Taken by the holder, never by an agent. Every attempt is kept on the server.',
  ]
  return `${own} ${rules.join(' ')}`
}
