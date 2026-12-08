// Courses (Slatebox Learn): the parts every surface shares, without Meteor, the engine or the database.
//
// There is no separate learning system. A course is a project (a drive) with a `course` record on the drive's own
// document; each step of its path is a slate of that project: a lesson to read, an overview to present, a knowledge
// check (a quiz board, its answers in the server's key store) or a group exercise. A step may be a drill-in moment
// under a read or present step (parentStepId, one level deep): the "›" notes of the overview open it.
//
//   cleanCourse(input, prior)       the record as it is kept: every field checked, limits held. Throws CourseError.
//   checkCourse(course, slates, keys)  what stops the course being published: { ok, problems }.
//   deriveProgress(course, facts)   which steps a learner has done, from what the server saw (learnProgress).
//
// The rules for a step being done:
//   read      the slate was open READ_DWELL_SECONDS or more in learn mode, and every drill-in under it was opened
//   present   the deck reached its last slide
//   check     an attempt the learner made themselves (not an agent's practice) scored at or above the pass mark
//   exercise  the facilitator credited the learner (group exercises, Learn U5b)

import { minutesText } from './minutes-text.mjs'
import { BadgeStandardError, cleanAlignment, cleanBasedOn, cleanLanguage } from './badge-standards.mjs'

export const COURSE_LIMITS = Object.freeze({ steps: 60, title: 120, summary: 600, stepTitle: 120, criteria: 300, badgeName: 80, minutes: 600, minPeople: 50 })
export const STEP_KINDS = Object.freeze(['read', 'present', 'check', 'exercise'])
export const COURSE_LEVELS = Object.freeze(['intro', 'core', 'advanced'])
export const RECERT_MONTHS = Object.freeze([0, 6, 12, 24])
export const EXERCISE_MODES = Object.freeze(['live', 'async'])
export const DEFAULT_PASS_MARK = 80
export const READ_DWELL_SECONDS = 20
// A course slate's moment (a library course played as a slate, server/learn/enrollments.mjs): its lesson is read once
// the learner reached its stops and spent this long on them in all, staying or moving on after reading (r3, TEST walk:
// 20 s per moment read as "nothing counts" to learners who read and moved on). A project course keeps READ_DWELL_SECONDS.
export const MOMENT_READ_SECONDS = 6
// The steps a drill-in may sit under: the overview (present) or a lesson (read).
export const DRILL_PARENT_KINDS = Object.freeze(['read', 'present'])

export class CourseError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'CourseError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

const SLUG = /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/
const ID = /^[A-Za-z0-9_-]{1,64}$/
const BOARD = /^[a-z0-9]{1,12}$/
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const invalid = (message, details) => new CourseError(400, 'invalid_request', message, details)
const words = (value, max) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '')
const mark = (value, what) => {
  if (value === undefined || value === null) return undefined
  if (!Number.isInteger(value) || value < 0 || value > 100) throw invalid(what + ' is a whole number from 0 to 100.')
  return value
}

// A badge-standards refusal as the course's own (400 invalid_request).
const standard = (clean) => {
  try {
    return clean()
  } catch (error) {
    if (error instanceof BadgeStandardError) throw invalid(error.message)
    throw error
  }
}

/** A path step as it is kept. `index` names it in a refusal. */
export function cleanStep(input, index = 0) {
  const where = 'Step ' + (index + 1)
  if (!plain(input)) throw invalid(where + ' is not a step.')
  const stepId = typeof input.stepId === 'string' ? input.stepId.trim() : ''
  if (!SLUG.test(stepId)) throw invalid(where + ' needs a stepId: a short slug of letters, digits, - and _.')
  if (!STEP_KINDS.includes(input.kind)) throw invalid(where + ' is one of: ' + STEP_KINDS.join(', ') + '.')
  if (typeof input.slateId !== 'string' || !ID.test(input.slateId)) throw invalid(where + ' names its slate.')
  const step = { stepId, kind: input.kind, slateId: input.slateId, title: words(input.title, COURSE_LIMITS.stepTitle), required: input.required !== false }
  if (input.parentStepId !== undefined && input.parentStepId !== null) {
    if (typeof input.parentStepId !== 'string' || !SLUG.test(input.parentStepId)) throw invalid(where + ': parentStepId names another step.')
    step.parentStepId = input.parentStepId
  }
  if (input.kind === 'check') {
    const passMark = mark(input.passMark, where + "'s pass mark")
    if (passMark !== undefined) step.passMark = passMark
    if (input.boardId !== undefined && input.boardId !== null) {
      if (typeof input.boardId !== 'string' || !BOARD.test(input.boardId)) throw invalid(where + ': boardId names one of the slate\'s boards.')
      if (input.boardId !== 'main') step.boardId = input.boardId
    }
  } else if (input.passMark !== undefined && input.passMark !== null) throw invalid(where + ': only a check step has a pass mark.')
  if (input.kind === 'exercise') {
    const exercise = plain(input.exercise) ? input.exercise : {}
    const minPeople = exercise.minPeople ?? 2
    if (!Number.isInteger(minPeople) || minPeople < 1 || minPeople > COURSE_LIMITS.minPeople) throw invalid(where + ': minPeople is from 1 to ' + COURSE_LIMITS.minPeople + '.')
    const mode = exercise.mode ?? 'live'
    if (!EXERCISE_MODES.includes(mode)) throw invalid(where + ': an exercise is live or async.')
    step.exercise = { format: words(exercise.format, 40) || 'exercise', minPeople, mode }
  } else if (input.exercise !== undefined && input.exercise !== null) throw invalid(where + ': only an exercise step says how the group works.')
  return step
}

/**
 * The course record from what a person or an agent sent (input), on top of the one kept (prior): the fields the
 * server sets (v, version, contentHash, publishedAt, rev) are never taken from the input. Throws CourseError.
 */
export function cleanCourse(input, prior = null) {
  if (!plain(input)) throw invalid('A course is an object with a title and a path.')
  const title = words(input.title ?? prior?.title, COURSE_LIMITS.title)
  if (!title) throw invalid('A course needs a title.')
  const level = input.level ?? prior?.level ?? 'intro'
  if (!COURSE_LEVELS.includes(level)) throw invalid('level is intro, core or advanced.')
  const minutes = input.minutes ?? prior?.minutes ?? 0
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > COURSE_LIMITS.minutes) throw invalid('minutes is a whole number from 0 to ' + COURSE_LIMITS.minutes + '.')
  const rawPath = input.path ?? prior?.path ?? []
  if (!Array.isArray(rawPath)) throw invalid('path is a list of steps.')
  if (rawPath.length > COURSE_LIMITS.steps) throw new CourseError(400, 'too_many_steps', `A course has at most ${COURSE_LIMITS.steps} steps.`)
  const path = rawPath.map((step, i) => cleanStep(step, i))
  const completionIn = plain(input.completion) ? input.completion : (prior?.completion ?? {})
  const completion = { allRequired: true, passMark: mark(completionIn.passMark, 'The course\'s pass mark') ?? DEFAULT_PASS_MARK }
  // the badge checks' attempts and the wait after them (assessment.mjs: 3 and 24 hours unless the author says)
  const attempts = completionIn.attempts ?? null
  if (attempts !== null) {
    if (!Number.isInteger(attempts) || attempts < 1 || attempts > 10) throw invalid('attempts is a whole number from 1 to 10.')
    completion.attempts = attempts
  }
  const coolOffHours = completionIn.coolOffHours ?? null
  if (coolOffHours !== null) {
    if (!Number.isInteger(coolOffHours) || coolOffHours < 0 || coolOffHours > 168) throw invalid('coolOffHours is a whole number of hours from 0 to 168.')
    completion.coolOffHours = coolOffHours
  }
  const badgeIn = input.badge === undefined ? prior?.badge : input.badge
  let badge = null
  if (badgeIn !== null && badgeIn !== undefined) {
    if (!plain(badgeIn)) throw invalid('badge is { name, color, icon, criteria, alignment?, basedOn? }.')
    badge = {
      name: words(badgeIn.name, COURSE_LIMITS.badgeName) || title.slice(0, COURSE_LIMITS.badgeName),
      color: /^#[0-9a-fA-F]{6}$/.test(String(badgeIn.color || '')) ? badgeIn.color : '#2d6cdf',
      icon: typeof badgeIn.icon === 'string' && /^[0-9]{1,12}$/.test(badgeIn.icon) ? badgeIn.icon : null,
      criteria: words(badgeIn.criteria, COURSE_LIMITS.criteria) || 'Finish every step and pass each knowledge check.',
    }
    // the badge standards (badge-standards.mjs): what the course aligns to and the openly licensed sources it adapts
    const alignment = standard(() => cleanAlignment(badgeIn.alignment))
    if (alignment.length) badge.alignment = alignment
    const basedOn = standard(() => cleanBasedOn(badgeIn.basedOn))
    if (basedOn.length) badge.basedOn = basedOn
  }
  const language = standard(() => cleanLanguage(input.language === undefined ? prior?.language : input.language))
  const recert = input.recertMonths === undefined ? (prior?.recertMonths ?? 0) : (input.recertMonths ?? 0)
  if (!RECERT_MONTHS.includes(recert)) throw invalid('recertMonths is 0, 6, 12 or 24.')
  const course = {
    v: 1,
    version: prior?.version ?? 0,
    rev: prior?.rev ?? 0,
    title,
    summary: words(input.summary ?? prior?.summary, COURSE_LIMITS.summary),
    level,
    minutes,
    path,
    completion,
    badge,
    recertMonths: recert,
    ...(language && { language }),
    contentHash: prior?.contentHash ?? null,
    publishedAt: prior?.publishedAt ?? null,
  }
  const broken = structuralProblems(course)
  if (broken.length) throw new CourseError(400, broken[0].code, broken[0].message, { problems: broken })
  return course
}

// The problems no saved path may have: these are refused at once, whoever sends them.
function structuralProblems(course) {
  const problems = []
  const path = course.path || []
  if (path.length > COURSE_LIMITS.steps) problems.push({ code: 'too_many_steps', message: `A course has at most ${COURSE_LIMITS.steps} steps.` })
  const byId = new Map()
  for (const step of path) {
    if (byId.has(step.stepId)) problems.push({ code: 'duplicate_step', stepId: step.stepId, message: `Two steps are called ${step.stepId}. Each stepId is used once.` })
    else byId.set(step.stepId, step)
  }
  for (const step of path) {
    if (!step.parentStepId) continue
    const parent = byId.get(step.parentStepId)
    if (!parent || parent === step) problems.push({ code: 'no_parent', stepId: step.stepId, message: `${label(step)} drills in from ${step.parentStepId}, which is not a step of this course.` })
    else if (parent.parentStepId) problems.push({ code: 'drill_too_deep', stepId: step.stepId, message: `${label(step)} drills in from a step that is itself a drill-in. Drill-ins go one level deep.` })
    else if (!DRILL_PARENT_KINDS.includes(parent.kind)) problems.push({ code: 'drill_parent_kind', stepId: step.stepId, message: `${label(step)} drills in from a ${parent.kind} step. Drill-ins sit under an overview (present) or a lesson (read).` })
  }
  return problems
}

const label = (step) => (step.title ? `"${step.title}"` : 'Step ' + step.stepId)

/**
 * What stops the course being published, every problem at once. `slates` describes each step's slate as the server
 * read it: { [slateId]: { inProject, checks: { [boardId]: keyRefs[] } } } (a missing slate: deleted or never there;
 * checks: the slate's quiz boards and the keyRefs their answer rule names). `keys` is what the key store holds:
 * { [slateId]: { [boardId]: keyRefs[] } }. Without `keys` the answers are not looked at.
 * → { ok, problems: [{ code, stepId?, message }] }
 */
export function checkCourse(course, slates = {}, keys = null) {
  const problems = structuralProblems(course || { path: [] })
  const path = course?.path || []
  if (!path.length) problems.push({ code: 'empty_path', message: 'The course has no steps yet.' })
  for (const step of path) {
    const slate = slates[step.slateId]
    if (!slate || !slate.inProject) {
      problems.push({ code: 'slate_outside_project', stepId: step.stepId, message: `${label(step)}'s slate is not in this project. Put it back, or take the step out.` })
      continue
    }
    if (step.kind !== 'check') continue
    const boardId = step.boardId || 'main'
    const keyRefs = slate.checks?.[boardId]
    if (!keyRefs) {
      problems.push({ code: 'not_a_check', stepId: step.stepId, message: `${label(step)} is a check, but its slate has no knowledge check${boardId === 'main' ? '' : ' on board ' + boardId}.` })
      continue
    }
    if (keys) {
      const kept = new Set(keys[step.slateId]?.[boardId] || [])
      const missing = keyRefs.filter((ref) => !kept.has(ref))
      if (missing.length) problems.push({ code: 'no_key', stepId: step.stepId, message: `${label(step)} has no answers kept for ${missing.length} ${missing.length === 1 ? 'question' : 'questions'}. Set them before publishing.` })
    }
  }
  return { ok: problems.length === 0, problems }
}

/** The pass mark of a check step: its own, else the course's. */
export const passMarkOf = (course, step) => step?.passMark ?? course?.completion?.passMark ?? DEFAULT_PASS_MARK

/** A score as a percent (0 when nothing could be scored). */
export const percentOf = (score, max) => (Number.isFinite(score) && Number.isFinite(max) && max > 0 ? Math.round((score / max) * 100) : 0)

/** The drill-ins under each step: { [stepId]: stepId[] }. */
export function childrenOf(course) {
  const out = {}
  for (const step of course?.path || []) if (step.parentStepId) (out[step.parentStepId] ||= []).push(step.stepId)
  return out
}

/**
 * Whether one step is done, from the facts the server kept for it:
 *   { seenAt, openedAt, dwellAt, lastSlideAt, bestApp: { score, max }, credited }
 * `children` are the facts of its drill-ins (a read step is done once every one of them was opened).
 */
export function stepDone(course, step, fact = {}, children = []) {
  if (!step) return false
  if (step.kind === 'read') return Boolean(fact.dwellAt) && children.every((child) => Boolean(child?.seenAt))
  if (step.kind === 'present') return Boolean(fact.lastSlideAt)
  if (step.kind === 'check') return Boolean(fact.bestApp) && percentOf(fact.bestApp.score, fact.bestApp.max) >= passMarkOf(course, step)
  if (step.kind === 'exercise') return fact.credited === true
  return false
}

/**
 * A learner's place in the course: every step done or not, how many of the required steps are done, the next step to
 * take (the first required step not done, in path order) and whether the course is complete.
 * → { steps: { [stepId]: { done, seen, best, bestPercent, attempts } }, done, required, percent, complete, next }
 */
export function deriveProgress(course, facts = {}) {
  const path = course?.path || []
  const kids = childrenOf(course)
  const steps = {}
  let done = 0
  let required = 0
  let next = null
  for (const step of path) {
    const fact = facts[step.stepId] || {}
    const isDone = stepDone(course, step, fact, (kids[step.stepId] || []).map((id) => facts[id]))
    const best = fact.best ? { score: fact.best.score, max: fact.best.max, percent: percentOf(fact.best.score, fact.best.max), via: fact.best.via || 'app' } : null
    steps[step.stepId] = { done: isDone, seen: Boolean(fact.seenAt), best, attempts: fact.attempts || 0, credited: fact.credited === true }
    if (step.required) {
      required += 1
      if (isDone) done += 1
      else if (!next) next = step.stepId
    }
  }
  if (!next) next = path.find((step) => !steps[step.stepId].done)?.stepId ?? null
  return { steps, done, required, percent: required ? Math.round((done / required) * 100) : 0, complete: path.length > 0 && done === required, next }
}

/** The steps in the order a learner walks them: the path's own order (drill-ins sit after their parent there). */
export const walkOrder = (course) => (course?.path || []).map((step) => step.stepId)

/** "Step 4 of 18" and the steps before and after, for the learn bar. null when the slate is not a step. */
export function stepPlace(course, stepId) {
  const order = walkOrder(course)
  const at = order.indexOf(stepId)
  if (at < 0) return null
  return { n: at + 1, of: order.length, prev: order[at - 1] ?? null, next: order[at + 1] ?? null, text: `Step ${at + 1} of ${order.length}` }
}

/** The steps a slate is in a course (a slate may be a step once per kind). */
export const stepsForSlate = (course, slateId) => (course?.path || []).filter((step) => step.slateId === slateId)

/** The words for a course's length: "About 25 minutes". */
// minutesText lives in minutes-text.mjs so the library cards read it without the course model (first load).
export { minutesText }

export const STEP_KIND_WORDS = Object.freeze({ read: 'Lesson', present: 'Overview', check: 'Knowledge check', exercise: 'Group exercise' })
