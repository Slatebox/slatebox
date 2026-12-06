// Building a course with the agent (Slatebox Learn U5a): the parts every surface shares, without Meteor, the engine or
// the database. The agent only proposes; the author keeps or discards each part (server/learn/builder.mjs).
//
//   cleanOutline(raw)        an outline the agent proposed, as it is kept: modules, their steps (read, present, check,
//                            exercise; drill-ins one level under a read or present step), each lesson's goal and its key
//                            facts. A fact keeps its source only when it is an http(s) address; one without stays, marked,
//                            so the review can say so (and no question may cite it).
//   outlinePath(outline, keep, made)  the course steps a kept outline adds (kept refs, the slates made for them).
//   cleanStepDraft(kind, raw, facts)  a step's draft as it is kept: a lesson's notes and moments, an overview's
//                            timeline, a knowledge check's questions (each must cite one of the lesson facts it tests, by
//                            factId, and that fact must have a source: an uncited question is rejected here, in code), or
//                            an exercise's template, prompt and injects.
//   reviewCourse(...)        the checklist review_course answers: every problem checkCourse finds, plus every lesson
//                            followed by a check, every fact with a source, the overview linking each moment, the
//                            timeline in order and the minutes fitting.
//   draftNoteOperations(...) the notes a kept lesson or overview draft adds to its slate (slate operations, add_nodes).
import { STEP_KINDS, DRILL_PARENT_KINDS, RECERT_MONTHS, checkCourse, childrenOf } from './course-model.mjs'
import { cleanAlignment, cleanBasedOn, cleanLanguage } from './badge-standards.mjs'
import { QUIZ_TYPES } from './quiz.mjs'
import { EXERCISE_TEMPLATE_IDS } from './exercises.mjs'
import { sectionTitleFrom } from './section-title.mjs'

export const BUILD_LIMITS = Object.freeze({
  topic: 300,
  audience: 160,
  documentText: 20000,
  feedback: 600,
  modules: 8,
  steps: 40,
  facts: 4,
  factText: 300,
  source: 500,
  goal: 240,
  title: 120,
  summary: 600,
  notes: 12,
  noteText: 400,
  moments: 10,
  questions: 8,
  injects: 8,
  injectText: 300,
  prompt: 300,
  roles: 8,
  roleName: 40,
  when: 24,
})

// How long each kind of step takes a learner, in minutes, for the review's "the minutes fit".
export const STEP_MINUTES = Object.freeze({ read: 4, present: 5, check: 3, exercise: 15 })

const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
// eslint-disable-next-line no-control-regex
const words = (value, max) => (typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '')
const REF = /^[A-Za-z0-9][A-Za-z0-9_-]{0,47}$/
const RECERT = RECERT_MONTHS
// An outline's badge-standard field, kept only when well formed: { [key]: value } or {} (an agent's stray entry never
// stops a build; the course record checks them again, course-model.mjs cleanCourse).
const lenient = (clean, key) => {
  try {
    const value = clean()
    return value.length ? { [key]: value } : {}
  } catch {
    return {}
  }
}
const lenientLanguage = (value) => {
  try {
    const tag = cleanLanguage(value)
    return tag ? { language: tag } : {}
  } catch {
    return {}
  }
}
const slugOf = (text, fallback) => {
  const slug = String(text || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40)
  return slug && /^[a-z0-9]/.test(slug) ? slug : fallback
}

export class BuildError extends Error {
  constructor(status, code, message, details) {
    super(message)
    this.name = 'BuildError'
    this.status = status
    this.code = code
    if (details) this.details = details
  }
}

/** A fact's source as it is kept: an http(s) address of at most 500 characters, else null. */
export function cleanSource(value) {
  if (typeof value !== 'string') return null
  const raw = value.trim()
  if (!raw || raw.length > BUILD_LIMITS.source) return null
  try {
    const url = new URL(raw)
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return null
    if (!url.hostname || !url.hostname.includes('.')) return null
    return url.href
  } catch {
    return null
  }
}

/** A year or a date, as the timeline orders it: "2012", "2017-06", "2022-11-30". null when it is not one. */
export function cleanWhen(value) {
  const text = typeof value === 'number' ? String(value) : words(value, BUILD_LIMITS.when)
  const at = text.match(/^(\d{4})(?:-(\d{2})(?:-(\d{2}))?)?$/)
  if (!at) return null
  const year = Number(at[1])
  if (year < 1000 || year > 2999) return null
  return text
}
const whenKey = (when) => (when ? when.padEnd(10, '-00').replace(/-$/, '') : null)

function cleanFacts(raw, stepRef) {
  const out = []
  for (const [i, item] of (Array.isArray(raw) ? raw : []).slice(0, BUILD_LIMITS.facts).entries()) {
    const text = words(plain(item) ? item.text : item, BUILD_LIMITS.factText)
    if (!text) continue
    out.push({ id: `${stepRef}-f${i + 1}`, text, source: cleanSource(plain(item) ? item.source : null) })
  }
  return out
}

/**
 * An outline the agent proposed (the propose_course_outline tool's input), as it is kept. Unknown kinds, steps past the
 * caps, drill-ins under a missing or non-lesson step and repeated refs are dropped and counted in `dropped`.
 * → { title, summary, level, minutes, audience, badge (name, criteria, alignment?, basedOn?), language?, recertMonths?, modules: [{ title, steps: [step] }], dropped }
 *   step: { ref, kind, title, goal, when?, parentRef?, facts: [{ id, text, source|null }], exercise? }
 */
export function cleanOutline(raw, { minutes = 0, audience = '' } = {}) {
  const input = plain(raw) ? raw : {}
  const title = words(input.title, BUILD_LIMITS.title)
  if (!title) throw new BuildError(422, 'no_outline', 'The agent did not propose a course. Say a little more about the topic and try again.')
  const dropped = { steps: 0, facts: 0 }
  const refs = new Set()
  const byRef = new Map()
  const modules = []
  let total = 0
  for (const [m, rawModule] of (Array.isArray(input.modules) ? input.modules : []).slice(0, BUILD_LIMITS.modules).entries()) {
    if (!plain(rawModule)) continue
    const steps = []
    for (const rawStep of Array.isArray(rawModule.steps) ? rawModule.steps : []) {
      if (!plain(rawStep) || !STEP_KINDS.includes(rawStep.kind) || total >= BUILD_LIMITS.steps) { dropped.steps += 1; continue }
      const stepTitle = words(rawStep.title, BUILD_LIMITS.title)
      if (!stepTitle) { dropped.steps += 1; continue }
      let ref = typeof rawStep.ref === 'string' && REF.test(rawStep.ref.trim()) ? rawStep.ref.trim() : slugOf(stepTitle, `step-${total + 1}`)
      for (let n = 2; refs.has(ref); n += 1) ref = `${ref.replace(/-\d+$/, '')}-${n}`
      refs.add(ref)
      const facts = rawStep.kind === 'read' || rawStep.kind === 'present' ? cleanFacts(rawStep.facts, ref) : []
      dropped.facts += Math.max(0, (Array.isArray(rawStep.facts) ? Math.min(rawStep.facts.length, BUILD_LIMITS.facts) : 0) - facts.length)
      const step = { ref, kind: rawStep.kind, title: stepTitle, goal: words(rawStep.goal, BUILD_LIMITS.goal), facts }
      const when = cleanWhen(rawStep.when)
      if (when) step.when = when
      if (typeof rawStep.parentRef === 'string' && rawStep.parentRef.trim()) step.parentRef = rawStep.parentRef.trim()
      if (rawStep.kind === 'exercise') {
        const format = EXERCISE_TEMPLATE_IDS.includes(rawStep.format) ? rawStep.format : 'private-round'
        step.exercise = { format, mode: rawStep.mode === 'async' ? 'async' : 'live', minPeople: 2 }
      }
      steps.push(step)
      byRef.set(ref, step)
      total += 1
    }
    // a module the agent left untitled is named from its own steps (its first reading step's title), never "Part 2"
    if (steps.length) modules.push({ title: words(rawModule.title, BUILD_LIMITS.title) || sectionTitleFrom(steps, m + 1, { max: BUILD_LIMITS.title }), steps })
  }
  // drill-ins: one level under a read or present step that came before them; any other parent is dropped (the step
  // stays, at the top level)
  const order = modules.flatMap((module) => module.steps.map((step) => step.ref))
  for (const module of modules) {
    for (const step of module.steps) {
      if (!step.parentRef) continue
      const parent = byRef.get(step.parentRef)
      const fine = parent && parent !== step && !parent.parentRef && DRILL_PARENT_KINDS.includes(parent.kind) && order.indexOf(parent.ref) < order.indexOf(step.ref)
      if (!fine) delete step.parentRef
    }
  }
  if (!total) throw new BuildError(422, 'no_outline', 'The agent proposed no steps. Say a little more about the topic and try again.')
  const wanted = Number.isInteger(input.minutes) && input.minutes > 0 ? input.minutes : minutes
  const badgeIn = plain(input.badge) ? input.badge : {}
  return {
    title,
    summary: words(input.summary, BUILD_LIMITS.summary),
    level: ['intro', 'core', 'advanced'].includes(input.level) ? input.level : 'intro',
    minutes: Math.max(0, Math.min(600, Number.isInteger(wanted) ? wanted : 0)),
    audience: words(input.audience || audience, BUILD_LIMITS.audience),
    badge: {
      name: words(badgeIn.name, 80) || title.slice(0, 80),
      criteria: words(badgeIn.criteria, 300) || 'Finish every step and pass each knowledge check.',
      // the badge standards (badge-standards.mjs): kept only when well formed, so a stray entry never stops a build
      ...lenient(() => cleanAlignment(badgeIn.alignment), 'alignment'),
      ...lenient(() => cleanBasedOn(badgeIn.basedOn), 'basedOn'),
    },
    ...lenientLanguage(input.language),
    ...(RECERT.includes(input.recertMonths) && input.recertMonths > 0 && { recertMonths: input.recertMonths }),
    modules,
    dropped,
  }
}

/** Every step of an outline, in order. */
export const outlineSteps = (outline) => (outline?.modules || []).flatMap((module) => module.steps.map((step) => ({ ...step, module: module.title })))

/**
 * The refs kept: `keep` is 'all' or a list of refs. A drill-in kept without its parent comes up to the top level.
 * → the outline's steps that are kept, in order.
 */
export function keptSteps(outline, keep = 'all') {
  const all = outlineSteps(outline)
  const wanted = keep === 'all' ? new Set(all.map((step) => step.ref)) : new Set(Array.isArray(keep) ? keep : [])
  const kept = all.filter((step) => wanted.has(step.ref))
  const keptRefs = new Set(kept.map((step) => step.ref))
  return kept.map((step) => (step.parentRef && !keptRefs.has(step.parentRef) ? (({ parentRef, ...rest }) => rest)(step) : step))
}

/**
 * The course steps a kept outline adds: each kept step on the slate made for it (made: { [ref]: slateId }), its stepId
 * its ref unless the course already has that stepId (then ref-2, ref-3 ...). → { path, stepIds: { [ref]: stepId } }
 */
export function outlinePath(steps, made, taken = []) {
  const used = new Set(taken)
  const stepIds = {}
  for (const step of steps) {
    let id = step.ref
    for (let n = 2; used.has(id); n += 1) id = `${step.ref}-${n}`.slice(0, 64)
    used.add(id)
    stepIds[step.ref] = id
  }
  const path = steps.map((step) => ({
    stepId: stepIds[step.ref],
    kind: step.kind,
    slateId: made[step.ref],
    title: step.title,
    ...(step.parentRef && stepIds[step.parentRef] && { parentStepId: stepIds[step.parentRef] }),
    ...(step.exercise && { exercise: { ...step.exercise } }),
  }))
  return { path, stepIds }
}

// ---- a step's draft ------------------------------------------------------------------------------

/** The facts a question may cite: those with a source. */
export const citable = (facts) => (facts || []).filter((fact) => fact && fact.source)

/**
 * A step's draft as it is kept, from the draft_course_step tool's input. `facts` are the lesson facts in scope (for a
 * check: every fact of the lessons it follows). Throws BuildError when nothing usable is left.
 *   read      { notes: [{ text, factIds }], moments: [{ title, text, factIds }] }
 *   present   { moments: [{ title, when?, text, factIds }] }  (the overview's timeline, in order)
 *   check     { title, questions: [question + factId], rejected: [{ prompt, why }] }
 *   exercise  { template, title, prompt, injects: [{ id, text }], roles: [name] }
 */
export function cleanStepDraft(kind, raw, facts = []) {
  const input = plain(raw) ? raw : {}
  const known = new Set((facts || []).map((fact) => fact.id))
  const factIdsOf = (value) => (Array.isArray(value) ? value.filter((id) => known.has(id)).slice(0, BUILD_LIMITS.facts) : [])
  if (kind === 'read') {
    const notes = (Array.isArray(input.notes) ? input.notes : []).slice(0, BUILD_LIMITS.notes)
      .map((note) => ({ text: words(plain(note) ? note.text : note, BUILD_LIMITS.noteText), factIds: factIdsOf(note?.factIds) })).filter((note) => note.text)
    const moments = cleanMoments(input.moments, factIdsOf)
    if (!notes.length) throw new BuildError(422, 'weak_draft', 'The agent drafted no notes for this lesson. Try again, or say what it should cover.')
    return { notes, moments }
  }
  if (kind === 'present') {
    const moments = cleanMoments(input.moments, factIdsOf)
    if (!moments.length) throw new BuildError(422, 'weak_draft', 'The agent drafted no moments for this overview. Try again, or say what it should cover.')
    return { moments }
  }
  if (kind === 'check') {
    const usable = new Map(citable(facts).map((fact) => [fact.id, fact]))
    const questions = []
    const rejected = []
    for (const question of (Array.isArray(input.questions) ? input.questions : []).slice(0, BUILD_LIMITS.questions)) {
      if (!plain(question)) continue
      const prompt = words(question.prompt, BUILD_LIMITS.prompt)
      if (!prompt || !QUIZ_TYPES.includes(question.type)) { rejected.push({ prompt: prompt || '(no question)', why: 'It is not a question of a kind a check holds.' }); continue }
      const factId = typeof question.factId === 'string' ? question.factId : null
      // every question cites the lesson fact it tests, and that fact has a source: else it is rejected
      if (!factId || !usable.has(factId)) {
        rejected.push({ prompt, why: factId && known.has(factId) ? 'The fact it cites has no source.' : 'It cites no lesson fact.' })
        continue
      }
      const { factId: _f, ...rest } = question
      questions.push({ ...rest, prompt, factId })
    }
    if (!questions.length) {
      throw new BuildError(422, 'uncited_questions', rejected.length
        ? 'Every question the agent wrote was rejected: each one must test a lesson fact that has a source. Add sources to the lesson facts, or try again.'
        : 'The agent wrote no questions. Try again.', { rejected })
    }
    return { title: words(input.title, BUILD_LIMITS.title) || 'Knowledge check', questions, rejected }
  }
  if (kind === 'exercise') {
    const template = EXERCISE_TEMPLATE_IDS.includes(input.template) ? input.template : 'private-round'
    const injects = (Array.isArray(input.injects) ? input.injects : []).slice(0, BUILD_LIMITS.injects)
      .map((inject, i) => ({ id: `i${i + 1}`, text: words(plain(inject) ? inject.text : inject, BUILD_LIMITS.injectText) })).filter((inject) => inject.text)
    const roles = (Array.isArray(input.roles) ? input.roles : []).slice(0, BUILD_LIMITS.roles).map((role) => words(role, BUILD_LIMITS.roleName)).filter(Boolean)
    const prompt = words(input.prompt, BUILD_LIMITS.prompt)
    if (template === 'incident-tabletop' && !injects.length) throw new BuildError(422, 'weak_draft', 'A tabletop needs at least one inject. Try again.')
    if (!prompt && !injects.length) throw new BuildError(422, 'weak_draft', 'The agent drafted no prompt for this exercise. Try again.')
    return { template, title: words(input.title, BUILD_LIMITS.title) || 'Group exercise', prompt, injects, roles }
  }
  throw new BuildError(400, 'invalid_request', 'That is not a step kind.')
}

function cleanMoments(raw, factIdsOf) {
  return (Array.isArray(raw) ? raw : []).slice(0, BUILD_LIMITS.moments).map((moment) => {
    if (!plain(moment)) return null
    const title = words(moment.title, BUILD_LIMITS.title)
    if (!title) return null
    const when = cleanWhen(moment.when)
    return { title, ...(when && { when }), text: words(moment.text, BUILD_LIMITS.noteText), factIds: factIdsOf(moment.factIds) }
  }).filter(Boolean)
}

/** A draft as the author reads it before keeping it: never a check's answers. */
export function draftPreview(kind, draft) {
  if (!draft) return null
  if (kind === 'check') {
    return {
      title: draft.title,
      questions: draft.questions.map((q) => ({ type: q.type, prompt: q.prompt, factId: q.factId, ...(q.choices && { choices: q.choices }), ...(q.items && { items: q.items }), ...(q.targets && { targets: q.targets }) })),
      rejected: draft.rejected || [],
    }
  }
  if (kind === 'exercise') return { template: draft.template, title: draft.title, prompt: draft.prompt, injects: draft.injects.length, roles: draft.roles }
  return structuredClone(draft)
}

// ---- notes a kept draft adds ---------------------------------------------------------------------

export const DRAFT_NOTE = Object.freeze({ width: 320, height: 150, gap: 40, columns: 3 })
export const DRILL_NOTE_STYLE = Object.freeze({ backgroundColor: '#e8f0fe' })

/**
 * The add_nodes operations that put a kept draft's notes on its slate, to the right of what is there.
 *   items   [{ text, link? }]   link: the address a "›" note opens (another slate of the course)
 *   nodes   the slate's notes now (so the new ones go beside them)
 */
export function draftNoteOperations(items, { nodes = [], idPrefix = 'learn' } = {}) {
  const placed = (nodes || []).map((node) => node?.options).filter((o) => o && Number.isFinite(o.xPos) && Number.isFinite(o.yPos))
  const origin = placed.length
    ? { x: Math.max(...placed.map((o) => o.xPos + (Number(o.width) || 0))) + 160, y: Math.min(...placed.map((o) => o.yPos)) }
    : { x: 200, y: 200 }
  const { width, height, gap, columns } = DRAFT_NOTE
  return items.map((item, i) => ({
    kind: 'add_nodes',
    count: 1,
    ids: [`${idPrefix}-${i + 1}`],
    shape: 'rectangle',
    text: item.text,
    x: Math.round(origin.x + (i % columns) * (width + gap)),
    y: Math.round(origin.y + Math.floor(i / columns) * (height + gap)),
    width,
    height,
    ...(item.link && { style: { ...DRILL_NOTE_STYLE, link: item.link } }),
  }))
}

/** A drill note's words: the moment, then its last line ending in "›" (imports/api/common/drill-links.mjs). */
export const drillNoteText = (title, when = null) => `${when ? when + ': ' : ''}${title} ›`

// ---- the review ----------------------------------------------------------------------------------

/**
 * The checklist review_course answers: every problem checkCourse finds, and the course-building checks. Pure.
 *   course   the course record
 *   build    the learnBuild record: { steps: { [stepId]: { facts, when } } }
 *   slateFacts, keyFacts  as checkCourse reads them
 *   links    { [stepId]: shareIds the step's slate links to with "›" notes }
 *   shareOf  { [slateId]: shareId }
 * → { ok, items: [{ code, stepId?, message, fix }] }
 */
export function reviewCourse({ course, build = {}, slateFacts = {}, keyFacts = null, links = {}, shareOf = {} }) {
  const items = checkCourse(course, slateFacts, keyFacts).problems.map((p) => ({ ...p, fix: fixFor(p.code) }))
  const path = course?.path || []
  const label = (step) => (step.title ? `"${step.title}"` : `Step ${step.stepId}`)
  const facts = (stepId) => build?.steps?.[stepId]?.facts || []
  // every lesson is followed by a check before the next lesson part ends (a check after it, anywhere later)
  const lessonish = path.filter((step) => !step.parentStepId && (step.kind === 'read' || step.kind === 'present'))
  for (const step of lessonish) {
    const at = path.indexOf(step)
    const nextLesson = path.findIndex((other, i) => i > at && !other.parentStepId && (other.kind === 'read' || other.kind === 'present'))
    const until = nextLesson < 0 ? path.length : nextLesson
    if (step.kind === 'present') continue
    if (!path.slice(at + 1, until).some((other) => other.kind === 'check')) {
      items.push({ code: 'lesson_without_check', stepId: step.stepId, message: `${label(step)} has no knowledge check after it.`, fix: 'Add a check step after it and draft it with the agent.' })
    }
  }
  // every fact has a source
  for (const step of path) {
    const missing = facts(step.stepId).filter((fact) => !fact.source)
    if (missing.length) items.push({ code: 'fact_without_source', stepId: step.stepId, message: `${label(step)} has ${missing.length} ${missing.length === 1 ? 'fact' : 'facts'} with no source.`, fix: 'Give each fact the address it comes from, or take the fact out.' })
  }
  // the overview links each moment under it
  const kids = childrenOf(course)
  for (const step of path.filter((item) => item.kind === 'present')) {
    const linked = new Set(links[step.stepId] || [])
    const unlinked = (kids[step.stepId] || []).map((id) => path.find((item) => item.stepId === id)).filter((child) => child && !linked.has(shareOf[child.slateId]))
    if (unlinked.length) items.push({ code: 'moment_not_linked', stepId: step.stepId, message: `${label(step)} does not link to ${unlinked.length === 1 ? label(unlinked[0]) : unlinked.length + ' of its moments'}.`, fix: 'Draft the overview again, or add a "›" note that opens each moment.' })
  }
  // the timeline is in order: steps (and drill-ins under each step) with a date go forward
  const dated = (list) => list.map((step) => ({ step, key: whenKey(build?.steps?.[step.stepId]?.when) })).filter((item) => item.key)
  const groups = [path.filter((step) => !step.parentStepId), ...Object.values(kids).map((ids) => ids.map((id) => path.find((s) => s.stepId === id)).filter(Boolean))]
  for (const group of groups) {
    const list = dated(group)
    for (let i = 1; i < list.length; i += 1) {
      if (list[i].key < list[i - 1].key) {
        items.push({ code: 'timeline_out_of_order', stepId: list[i].step.stepId, message: `${label(list[i].step)} (${build.steps[list[i].step.stepId].when}) comes after ${label(list[i - 1].step)} (${build.steps[list[i - 1].step.stepId].when}).`, fix: 'Move it earlier in the path.' })
        break
      }
    }
  }
  // the minutes fit: the steps' own time within half again or half of what the course says
  const need = path.reduce((sum, step) => sum + (STEP_MINUTES[step.kind] || 0), 0)
  if (course?.minutes > 0 && path.length && (need > course.minutes * 1.5 || need < course.minutes * 0.5)) {
    items.push({ code: 'minutes_do_not_fit', message: `The course says about ${course.minutes} minutes, but its ${path.length} steps take about ${need}.`, fix: `Set the course to about ${need} minutes, or ${need > course.minutes ? 'take some steps out' : 'add steps'}.` })
  }
  return { ok: items.length === 0, items }
}

const FIXES = {
  empty_path: 'Ask the agent for an outline, or add slates of the project as steps.',
  slate_outside_project: 'Move the slate back into the project, or take the step out.',
  not_a_check: 'Draft the check with the agent: it puts a knowledge check on the slate.',
  no_key: 'Set the answers of each question (or draft the check again).',
}
const fixFor = (code) => FIXES[code] || 'Fix it in the path.'

/** About how many minutes a path takes. */
export const pathMinutes = (path) => (path || []).reduce((sum, step) => sum + (STEP_MINUTES[step.kind] || 0), 0)

// ---- the course as slates (a course IS a slate) ------------------------------------------------------------------

/**
 * A course the agent helped build, as the entry the course compiler reads (the library's entry shape: course-pack.mjs,
 * library-courses/index.mjs): its record, and each path step with what the builder kept for it. The compiler
 * (course-compile.mjs, through scriptFromCourse) turns it into the same real slates every library course plays as:
 * exhibits from a lesson's facts with sources, chapters for lessons without, an era check board per knowledge check,
 * an exercise card per exercise. Pure.
 *   course  the project's course record (path, title, badge...)
 *   build   the build record ({ steps: { [stepId]: { goal, facts, when, exercise? } } })
 *   drafts  { [stepId]: the step's kept draft } (the latest applied learn.build draft: a check's questions and answers,
 *           a lesson's notes, an overview's intro)
 * → { entry, skipped: [{ stepId, reason }] }: a step the compiler cannot play yet (a check with no kept questions) is
 * left out and said, never guessed.
 */
export function buildCourseEntry({ projectId, course, build = {}, drafts = {} }) {
  const kept = build?.steps || {}
  const skipped = []
  const steps = []
  for (const step of course?.path || []) {
    const mine = kept[step.stepId] || {}
    const draft = drafts[step.stepId] || null
    const base = { stepId: step.stepId, kind: step.kind, title: step.title || step.stepId, ...(step.parentStepId && { parentStepId: step.parentStepId }), ...(step.required === false && { required: false }) }
    if (step.kind === 'check') {
      const questions = (draft?.questions || []).filter((q) => q && q.prompt)
      if (!questions.length) { skipped.push({ stepId: step.stepId, reason: 'no_questions' }); continue }
      steps.push({ ...base, passMark: step.passMark ?? course?.completion?.passMark ?? 80, questions: structuredClone(questions) })
      continue
    }
    if (step.kind === 'exercise') {
      const exercise = mine.exercise || (draft?.template ? { template: draft.template, title: step.title, prompt: draft.prompt || '', roles: draft.roles || [], injects: (draft.injects || []).map((i) => (typeof i === 'string' ? i : i?.text)).filter(Boolean) } : null)
      if (!exercise?.template) { skipped.push({ stepId: step.stepId, reason: 'no_exercise' }); continue }
      steps.push({ ...base, exercise: structuredClone(exercise) })
      continue
    }
    const facts = citable(mine.facts).map((f, i) => ({ id: f.id || `${step.stepId}-f${i + 1}`, text: String(f.text || ''), source: f.source }))
    const notes = (draft?.notes || []).map((n) => (typeof n === 'string' ? n : n?.text)).filter(Boolean)
    steps.push({
      ...base, ...(mine.when && { when: mine.when }), ...(mine.goal && { short: mine.goal }), facts, notes, after: [],
      ...(step.kind === 'present' && { intro: draft?.intro || course?.summary || '', closing: draft?.closing || '' }),
    })
  }
  const entry = {
    slug: String(projectId || 'course'),
    title: course?.title || 'Course',
    course: {
      title: course?.title || 'Course', summary: course?.summary || '', level: course?.level, minutes: course?.minutes,
      completion: { passMark: course?.completion?.passMark ?? 80 }, ...(course?.badge && { badge: course.badge }),
    },
    steps,
  }
  return { entry, skipped }
}
