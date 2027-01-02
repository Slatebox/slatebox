// The course page's model (Slatebox Learn, course v2 unit A): its tabs and their URL hash, the path as era bands of
// steps with each step's state for the learner, the overview's chapters, and which buttons the page offers.
//
// Taking a course is enrolling, never copying (owner, 2026-12-03): Start course opens the guided course player on the
// published course (read-only slates; progress, answers and the badge live in the learner's enrollment), and Resume
// picks up where they left off. "Copy this course to edit it" is a separate action: library.fork makes a project of
// the person's own as an author (CC BY 4.0). A guest or a phone can take a course; copying waits for an account and a
// computer.
//
// The player's address is coursePlayerPath: /library/<slug>/play, ?step=<path stepId> to open at a step. The player
// maps a path step to its first script step (course-script.mjs `pathStepId`).
//
// Pure: no Meteor, no React. Shared by the browser and the node tests.
import { STEP_KIND_WORDS, deriveProgress, minutesText } from '../../../../api/common/learn/course-model.mjs'
import { resumeIndex, stepPlaceText } from '../../../../api/common/learn/course-script.mjs'
import { relatedFor } from '../../../../api/common/learn/library-courses/related.mjs'
import { START_COURSE_PATH } from '../../../../api/common/educator-start.mjs'
import { QUICK_WORDS } from '../../../../api/common/learn/course-quick.mjs'
import { afterQuickWords, resumeWords } from '../../../../api/common/learn/course-finish.mjs'

const FRAME_ERAS = new Set(['opening', 'closing'])

// ---- Tabs ---------------------------------------------------------------------------------------------------------

export const COURSE_TABS = Object.freeze([
  Object.freeze({ key: 'overview', label: 'Overview' }),
  Object.freeze({ key: 'path', label: 'Path' }),
  Object.freeze({ key: 'about', label: 'About' }),
])
const TAB_KEYS = COURSE_TABS.map((tab) => tab.key)

/** The tab a URL hash opens ("#path" → path); anything else opens the overview. */
export const tabFromHash = (hash) => {
  const key = String(hash || '').replace(/^#/, '').toLowerCase()
  return TAB_KEYS.includes(key) ? key : 'overview'
}
/** The hash a tab keeps in the URL, so a link, a reload or Back opens the same tab. */
export const tabHash = (key) => `#${TAB_KEYS.includes(key) ? key : 'overview'}`
/** The ids that tie a tab to its panel (aria-controls, aria-labelledby). */
export const tabA11y = (key) => ({ tabId: `course-tab-${key}`, panelId: `course-panel-${key}` })

// ---- The player ---------------------------------------------------------------------------------------------------

/** The guided course player for a library course, at a path step when given. */
export function coursePlayerPath(item, stepId = null) {
  const at = encodeURIComponent(item?.slug || item?.id || '')
  return `/library/${at}/play${stepId ? `?step=${encodeURIComponent(stepId)}` : ''}`
}

// ---- The hero's title ---------------------------------------------------------------------------------------------

/**
 * How large the hero sets a course's title, by its length, so Start course stays on the first screen (corpus audit
 * 2026-12-08: at 1440x900 a 42 to 55 character title ran to five lines at 86px and pushed Start course below the fold
 * on four courses). Short titles keep the poster size; longer ones step down and run wider. → { fontSize, maxWidth }
 */
export function heroTitleLook(title) {
  const n = String(title || '').trim().length
  if (n <= 24) return { fontSize: 'clamp(40px, 6vw, 88px)', maxWidth: '13ch' }
  if (n <= 36) return { fontSize: 'clamp(36px, 5vw, 72px)', maxWidth: '15ch' }
  return { fontSize: 'clamp(32px, 4vw, 58px)', maxWidth: '19ch' }
}

// ---- Keep going ---------------------------------------------------------------------------------------------------

const KIND_LABELS = Object.freeze({ course: 'Course', presentation: 'Presentation', infographic: 'Infographic' })
/** The last card: make a course of your own with the agent (the course builder). */
export const MAKE_YOUR_OWN = Object.freeze({ kind: 'make', label: 'Your turn', title: 'Make your own course with the agent', to: START_COURSE_PATH })

/**
 * The course page's "Keep going" row: a built-in course's related library items (library-courses/related.mjs, at most
 * four), then Make your own course. Any other course offers Make your own only. → [{ kind, label, title, to }]
 */
export function keepGoingCards(item) {
  const own = item?.origin === 'builtin' ? relatedFor(item.slug).slice(0, 4) : []
  return [...own.map((r) => ({ kind: r.kind, label: KIND_LABELS[r.kind], title: r.title, to: `/library/${encodeURIComponent(r.slug)}` })), MAKE_YOUR_OWN]
}

// ---- Bands and steps ----------------------------------------------------------------------------------------------

const yearsOf = (steps, content) => steps.map((s) => content?.steps?.[s.stepId]?.when).filter(Boolean)
const spanOf = (steps, content) => {
  const years = yearsOf(steps, content)
  if (!years.length) return ''
  const [first, last] = [years[0], years[years.length - 1]]
  return first === last ? String(first) : `${first} to ${last}`
}

/**
 * The path in bands, in order: an opening band (the overview), one band per era, and a closing band (what comes
 * after the last check). A script names each step's era (`steps[].era` by `pathStepId`); a course without one is cut
 * after each knowledge check. → [{ id, kind: 'opening'|'era'|'closing', title, span, steps }]
 */
export function pathBands({ content = null, script = null } = {}) {
  const path = content?.course?.path || []
  const eraOf = new Map()
  // the overview (a present step) frames every era, so its chapters never place it in one
  const overview = new Set(path.filter((s) => s.kind === 'present').map((s) => s.stepId))
  for (const step of script?.steps || []) {
    if (!step.pathStepId || !step.era || FRAME_ERAS.has(step.era) || eraOf.has(step.pathStepId)) continue
    if (step.kind === 'chapter' && overview.has(step.pathStepId)) continue
    eraOf.set(step.pathStepId, step.era)
  }
  const eras = new Map((script?.eras || []).map((era) => [era.id, era]))
  const bands = []
  let current = null
  const open = (band) => { current = { ...band, steps: [] }; bands.push(current) }
  if (eraOf.size) {
    const firstEra = path.findIndex((s) => eraOf.has(s.stepId))
    path.forEach((step, i) => {
      const era = eraOf.get(step.stepId)
      if (era) {
        if (current?.id !== era) open({ id: era, kind: 'era', title: eras.get(era)?.title || '', span: eras.get(era)?.span || '' })
      } else {
        const id = i < firstEra ? 'opening' : 'closing'
        if (current?.id !== id) open({ id, kind: id, title: '', span: '' })
      }
      current.steps.push(step)
    })
  } else {
    const lastCheck = path.map((s) => s.kind).lastIndexOf('check')
    let n = 0
    path.forEach((step, i) => {
      const id = i === 0 && step.kind === 'present' && path.length > 1 ? 'opening' : lastCheck >= 0 && i > lastCheck ? 'closing' : null
      if (id) {
        if (current?.id !== id) open({ id, kind: id, title: '', span: '' })
      } else if (!current || current.kind !== 'era' || current.closed) {
        n += 1
        open({ id: `part-${n}`, kind: 'era', title: `Part ${n}`, span: '' })
      }
      current.steps.push(step)
      if (step.kind === 'check' && current.kind === 'era') current.closed = true
    })
  }
  return bands.map(({ closed: _c, ...band }) => ({
    ...band,
    title: band.title || (band.kind === 'opening' ? 'Start here' : band.kind === 'closing' ? 'After the course' : ''),
    span: band.span || (band.kind === 'era' ? spanOf(band.steps, content) : ''),
  }))
}

/** A course record's steps as deriveProgress reads them (a library record leaves `required` out unless false). */
export const progressCourse = (course) => ({ ...course, path: (course?.path || []).map((s) => ({ ...s, required: s.required !== false })) })

/**
 * The learner's place from their enrollment (the player's record: `{ at, facts | progress }`, `at` the script step
 * they were on), or null when they have not started. → deriveProgress's answer plus `resumeStepId`, the path step
 * they are at (the script step's pathStepId, else the first step not done).
 */
export function enrollmentProgress(course, enrollment, script = null) {
  if (!enrollment) return null
  // learn.course gives progress.steps as a list in path order; the page reads it by step id
  const own = enrollment.progress
  const progress = own?.steps
    ? { ...own, steps: Array.isArray(own.steps) ? Object.fromEntries(own.steps.map((s) => [s.stepId, s])) : own.steps }
    : deriveProgress(progressCourse(course), enrollment.facts || {})
  // a course slate's stop (an era frame, the overview) stands for the script step before it (atStep)
  const atId = enrollment.atStep || enrollment.at
  const atStep = atId ? (script?.steps || []).find((s) => s.id === atId) : null
  return {
    ...progress, at: atStep ? atStep.id : null, resumeStepId: atStep?.pathStepId || enrollment.resumeStepId || progress.next || null,
    // where the learner left off, as the server names it (course-resume.mjs continuePlace: the era and the stop)
    place: enrollment.place || null,
    // how far the nearest finish is, as the server counts it (course-quick-resume.mjs finishLeft: { left, run })
    finish: enrollment.finish || null,
  }
}

/**
 * The path track: each band with its steps as nodes. A node's state is "done", "next" (the step to take now) or
 * "todo"; nobody enrolled sees every step as "todo". The badge closes the track: "earned" once the course is
 * complete, else "locked". → { bands: [{ ...band, nodes }], badge, total }
 */
export function pathTrack({ content = null, script = null, progress = null } = {}) {
  const course = content?.course || {}
  const order = (course.path || []).map((s) => s.stepId)
  const next = progress ? (progress.complete ? null : progress.resumeStepId || progress.next) : null
  const bands = pathBands({ content, script }).map((band) => ({
    ...band,
    nodes: band.steps.map((step) => {
      const own = progress?.steps?.[step.stepId]
      const state = own?.done ? 'done' : step.stepId === next ? 'next' : 'todo'
      return {
        stepId: step.stepId,
        n: order.indexOf(step.stepId) + 1,
        title: step.title,
        kind: step.kind,
        words: STEP_KIND_WORDS[step.kind] || 'Step',
        when: content?.steps?.[step.stepId]?.when || null,
        optional: step.required === false,
        state,
        // (an agent's score is not the learner's)
        best: own?.best && own.best.via !== 'agent' ? (own.best.percent ?? (own.best.max ? Math.round((own.best.score / own.best.max) * 100) : null)) : null,
      }
    }),
  }))
  return {
    bands,
    total: order.length,
    badge: { name: course.badge?.name || '', color: course.badge?.color || null, criteria: course.badge?.criteria || '', state: progress?.complete ? 'earned' : 'locked' },
  }
}

/**
 * "Step 7 of 48" for where the learner picks up: their place in the script the player walks, else in the path; after
 * the quick run, the stop the full course goes on at ("Next: <stop>", else "Continue the full course": afterQuick).
 * → { stepId, text, afterQuick? } or null.
 */
export function resumePlace(content, progress, script = null) {
  if (!progress) return null
  // after the quick run (its finale saved as the place): the stop the full course goes on at, never the finale's place
  const after = progress.complete ? '' : afterQuickWords(progress.finish)
  if (after) return { stepId: progress.resumeStepId || null, text: after, era: null, afterQuick: true }
  if (progress.place?.text) return { stepId: progress.resumeStepId || null, text: progress.place.text, era: progress.place.era || null }
  if (script && progress.at) return { stepId: progress.resumeStepId, text: stepPlaceText(resumeIndex(script, progress.at), script.steps.length) }
  const order = (content?.course?.path || []).map((s) => s.stepId)
  const at = progress.resumeStepId ? order.indexOf(progress.resumeStepId) : -1
  return at < 0 ? null : { stepId: progress.resumeStepId, text: stepPlaceText(at, order.length) }
}

// ---- Buttons ------------------------------------------------------------------------------------------------------

/**
 * What the page offers. `primary` is always there (a guest and a phone can take a course): Start course, Continue where
 * you left off (the place is the caption: "You are at Deep learning takes off · AlexNet."), or Review once complete.
 * `copy` (Copy this course to edit it) is for a signed-in person on a computer: copying makes a project they edit,
 * which a guest account cannot keep and a phone cannot edit.
 * `quick`: the course has a quick run (course-quick.mjs quickSteps): `quick` (Quick run, about 10 minutes) is offered
 * beside the full course until it is complete, and a start reads "Full course".
 * `resume` (a learner part way through, course-finish.mjs resumeWords): "Pick up where you left off: 7 stops to the
 * finish"; when that finish is the quick run's (progress.finish.run 'quick'), the main button continues the quick run
 * (run: 'quick') and the second is the full course (quick.full); a learner who finished the quick run
 * (progress.finish.quickDone) gets "Continue the full course".
 * → { primary: { label, stepId, resume?, run? }, quick?: { label, full? }, copy: boolean }
 */
export function courseActions({ progress = null, place = null, signedIn = false, guest = false, phone = false, quick = false, quickFirst = false } = {}) {
  // Continue opens the player with no step: the player picks up from the enrollment itself (its stop and camera).
  let primary = { label: 'Start course', stepId: null }
  if (progress?.complete) primary = { label: 'Review the course', stepId: null }
  else if (progress) primary = { label: 'Continue where you left off', stepId: null, ...(place?.text && { place: place.text }) }
  // a course with a quick run (course-quick.mjs) offers it beside the full course until the badge is earned: a start
  // reads "Full course", and the quick run is the second button (its progress carries into the full course)
  // coming back mid-way (2026-12-13): "Pick up where you left off: 7 stops to the finish" over the buttons, from the
  // server's count; a learner whose place is the quick run's continues the quick run, the full course one click away
  const resume = progress && !progress.complete ? resumeWords(progress.finish) : ''
  if (resume) primary = { ...primary, resume }
  // the quick run finished (its finale is the place: finishLeft quickDone): the main button goes on into the full
  // course, at the first stop the badge needs (the player's quickResume), never the finale again
  if (resume && progress.finish?.quickDone) {
    const { place: _finale, ...rest } = primary
    primary = { ...rest, label: QUICK_WORDS.continue }
  }
  if (quick && resume && progress.finish?.run === 'quick') {
    return { primary: { ...primary, label: QUICK_WORDS.continueQuick, run: 'quick' }, quick: { label: QUICK_WORDS.full, full: true }, copy: Boolean(signedIn && !guest && !phone) }
  }
  if (quick && !progress?.complete) {
    if (!progress) primary = { ...primary, label: QUICK_WORDS.full }
    // quickFirst (settings.public.learn.quickFirst, course-quick.mjs): a learner who has not started gets the quick run
    // as the filled button, the full course beside it; a learner with a place keeps Continue first
    const lead = quickFirst === true && !progress ? { quickFirst: true } : {}
    return { primary, quick: { label: QUICK_WORDS.offer }, ...lead, copy: Boolean(signedIn && !guest && !phone) }
  }
  return { primary, copy: Boolean(signedIn && !guest && !phone) }
}

// ---- Overview chapters --------------------------------------------------------------------------------------------

/**
 * The overview's chapters, played on the Overview tab: the opening, one per era (its span, its title and its
 * moments on a timeline), and the closing. A script's chapter steps give the kicker, headline and deck; a course
 * without one is told from its record. → [{ id, band, kicker, headline, deck, moments: [{ stepId, title, when }],
 * stepId }]
 */
export function overviewChapters({ content = null, script = null, item = null } = {}) {
  const course = content?.course || {}
  const bands = pathBands({ content, script })
  const momentsOf = (band) => (band?.steps || []).filter((s) => s.kind === 'read').map((s) => ({ stepId: s.stepId, title: s.title, when: content?.steps?.[s.stepId]?.when || null }))
  const first = (course.path || [])[0]?.stepId || null
  // the overview's chapters: those on a present step (a chapter on a lesson is that lesson, played in the player)
  const presents = new Set((course.path || []).filter((s) => s.kind === 'present').map((s) => s.stepId))
  const chapterSteps = (script?.steps || []).filter((s) => s.kind === 'chapter')
  const onOverview = chapterSteps.filter((s) => presents.has(s.pathStepId))
  const scripted = onOverview.length ? onOverview : chapterSteps
  if (scripted.length) {
    return scripted.map((s) => {
      const band = bands.find((b) => b.id === s.era) || null
      return { id: s.id, band: band?.kind === 'era' ? band.id : 'neutral', kicker: s.kicker || band?.span || '', headline: s.headline || s.title, deck: s.body || '', moments: band?.kind === 'era' ? momentsOf(band) : [], stepId: s.pathStepId || first }
    })
  }
  const eras = bands.filter((b) => b.kind === 'era')
  const length = minutesText(course.minutes)
  return [
    { id: 'opening', band: 'neutral', kicker: ['A course', length].filter(Boolean).join(' · '), headline: course.title || item?.title || '', deck: course.summary || item?.summary || '', moments: [], stepId: first },
    ...eras.map((band) => ({ id: band.id, band: band.id, kicker: band.span, headline: band.title, deck: '', moments: momentsOf(band), stepId: momentsOf(band)[0]?.stepId || band.steps[0]?.stepId || first })),
    ...(course.badge?.name ? [{ id: 'closing', band: 'neutral', kicker: 'At the end', headline: `Earn the badge: ${course.badge.name}`, deck: course.badge.criteria || '', moments: [], stepId: first }] : []),
  ]
}
