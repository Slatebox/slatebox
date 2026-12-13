// The quick run (2026-12-10, from the learner data: 77 starts, 0 completions ever; courses run 44 to 80 stops and 79%
// of learners stop by step 1). Every course over QUICK_LIMITS.over steps offers "Quick run, about 10 minutes" beside
// "Full course": a marked subset of its stops (the opening, 3 or 4 core exhibits, 2 badge checks), played on the same
// slate. The camera still pans and zooms the one slate between them: no deck cuts. It ends on the course's real finale
// with QUICK_WORDS.finale. There is no badge for the quick run; its progress and its passed checks are the course's own
// (the same enrollment, the same answers), so they carry into the full course, and the badge needs the full course.
//
// Stored as data: `quick: true` on the script steps of the run (course-script.mjs). A library course marks its own
// (library-courses/*.script.mjs); an agent-built course has them marked for it (withQuick, from deriveQuick) before it
// is compiled and published (server/learn/builder.mjs, server/learn/public-publish.mjs). The course's finale always
// ends the run and is never marked. The quality gate's quick-run item (course-quality.mjs quickItem) holds every course over 20 steps to
// a quick run of at most 12 stops, its finale included (QUICK_LIMITS.max; a stop here is a script step: a badge check is
// one stop, however many questions it asks, as the learner counts it on the bar: course-finish.mjs stopGroups).
//
// Pure: no Meteor, no database. The course page (Quick run button), the player (?run=quick), the course-build answers
// (quickRunUrl) and the node tests read this file; the quality gate's quick-run item is course-quality.mjs quickItem,
// and teach before you test inside the run is course-quick-teach.mjs (it loads the layout code, so it stays apart).

export const QUICK_LIMITS = Object.freeze({
  /** A course of more steps than this offers a quick run (and the quality gate asks for one). */
  over: 20,
  /**
   * A quick run has at most this many stops, its finale included, counted as the learner counts them: a script step is
   * one stop, so a badge check is one stop however many questions it asks (course-finish.mjs stopGroups, the bar's
   * "Stop 6 of 10 · question 2 of 3"). The quality gate, the compiler's pick, the probe and the tests all read it as
   * `count <= QUICK_LIMITS.max` (2026-12-13; it was `under: 12`, read as fewer than 12 in some places and at most 12 in others).
   */
  max: 12,
  /**
   * A quick run plays at most this many screens, counted as the learner moves through them: the overview, every part of an
   * exhibit, every question of a badge check (each its own screen, "question 2 of 3") and the finale. The 12-stop rule
   * counts a badge check as one stop, so a run of 12 stops with two 3-question checks played 16 screens or more (edges
   * A12, 2026-12-13: learners saw 12 to 15). The quality gate's quick-screens item (course-quality.mjs) reads it.
   */
  screens: 15,
  /** The core exhibits a derived run takes: at most this many, at least `exhibitsMin` when the course has them. */
  exhibits: 4,
  exhibitsMin: 3,
  /** The badge checks a derived run takes (each with the exhibits of its own section before it). */
  checks: 2,
  /** The exhibits a derived run takes from one section. */
  perSection: 2,
})

/** What the quick run says, wherever it is offered or ends (UI copy: plain words, US spelling, "agent" not "AI"). */
export const QUICK_WORDS = Object.freeze({
  offer: 'Quick run, about 10 minutes',
  full: 'Full course',
  title: 'Quick run',
  finale: 'You finished the quick run. Your progress carries into the full course; the badge needs the full course.',
  continue: 'Continue the full course',
  continueQuick: 'Continue the quick run',
  caption: 'The quick run plays the opening, a few core lessons and badge checks on the same slate. Your answers and passed checks carry into the full course; the badge needs the full course.',
})

const list = (value) => (Array.isArray(value) ? value : [])
const plain = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)
const base = (id) => String(id ?? '').split('~')[0]

/** Whether a script has more steps than a course needs before it offers a quick run. */
export const wantsQuick = (script) => list(script?.steps).length > QUICK_LIMITS.over

/** The steps a script marks for its quick run (quick: true), in script order; the finale is never one of them. */
export const markedQuick = (script) => list(script?.steps).filter((s) => plain(s) && s.quick === true && s.kind !== 'finale').map((s) => s.id)

/**
 * A quick run for a course that marks none: the opening (its first step when that is a chapter), then the first
 * sections that end in a badge check, each with up to QUICK_LIMITS.perSection of its own exhibits before the check and
 * the check itself, until QUICK_LIMITS.checks checks; then, when that left fewer than QUICK_LIMITS.exhibitsMin
 * exhibits, the earliest other exhibits. Stays within QUICK_LIMITS.max stops with the finale. A course of
 * QUICK_LIMITS.over steps or fewer needs none: → []. → [step id] in script order.
 */
export function deriveQuick(script) {
  const steps = list(script?.steps).filter(plain)
  if (steps.length <= QUICK_LIMITS.over) return []
  const pick = new Set()
  const first = steps[0]
  if (first?.kind === 'chapter') pick.add(first.id)
  let exhibits = 0
  let checks = 0
  const eras = [...new Set(steps.map((s) => s.era))]
  for (const era of eras) {
    if (checks >= QUICK_LIMITS.checks) break
    const at = steps.findIndex((s) => s.era === era && s.kind === 'eraCheck')
    if (at < 0) continue
    const own = steps.slice(0, at).filter((s) => s.era === era && s.kind === 'exhibit').slice(0, QUICK_LIMITS.perSection)
    if (!own.length || exhibits + own.length > QUICK_LIMITS.exhibits) continue
    for (const s of own) pick.add(s.id)
    pick.add(steps[at].id)
    exhibits += own.length
    checks += 1
  }
  for (const s of steps) {
    if (exhibits >= QUICK_LIMITS.exhibitsMin) break
    if (s.kind !== 'exhibit' || pick.has(s.id)) continue
    pick.add(s.id)
    exhibits += 1
  }
  if (!exhibits) return []
  // at most QUICK_LIMITS.max stops with the finale (the picks above stay well inside it)
  const room = QUICK_LIMITS.max - (steps.some((s) => s.kind === 'finale') ? 1 : 0)
  return steps.filter((s) => pick.has(s.id)).map((s) => s.id).slice(0, room)
}

/** The quick run's steps: the script's own marks, else derived (deriveQuick). → [step id] */
export function quickSteps(script) {
  const marked = markedQuick(script)
  return marked.length ? marked : deriveQuick(script)
}

/**
 * The script with its quick run marked (quick: true on `ids`, by default deriveQuick's), for a course that marks none
 * (an agent-built course, before it is compiled and published: pass taughtQuick's ids). A script that marks its own,
 * or needs none, comes back as it was.
 */
export function withQuick(script, ids = deriveQuick(script)) {
  if (!plain(script) || markedQuick(script).length) return script
  const set = new Set(list(ids))
  if (!set.size) return script
  return { ...script, steps: script.steps.map((s) => (plain(s) && set.has(s.id) && s.kind !== 'finale' ? { ...s, quick: true } : s)) }
}

/**
 * The tour the quick run plays: the course's own overview, then every stop of the quick steps (an exhibit's parts and a
 * badge check's questions with it), then the course's finale, marked quickFinale. The stops keep their camera beats and
 * their gates, so the camera pans and zooms the one slate between them. → { version, decor, steps, quick: true } or
 * null (the course has no quick run, or no finale to end it on).
 */
export function quickTour(tour, script) {
  // the compiler's pick (tour.quick: the marks, or the run it picked and taught first), else the script's own marks.
  // Never a fresh deriveQuick here: that pick was not measured for teach before you test (course-quick-teach.mjs), so a
  // course published before quick runs existed (no tour.quick, no marks) plays no quick run rather than an untaught one.
  const ids = new Set(list(tour?.quick).length ? tour.quick : markedQuick(script))
  if (!ids.size) return null
  const stops = list(tour?.steps)
  const finale = [...stops].reverse().find((s) => s?.kind === 'finale')
  if (!finale) return null
  const kept = stops.filter((s) => s && s !== finale && (s.id === '~overview' || ids.has(base(s.id))))
  if (!kept.some((s) => s.id !== '~overview')) return null
  return { ...tour, steps: [...kept, { ...finale, quickFinale: true }], quick: true }
}

/** Stops of the quick run as the quality gate counts them: its steps and the finale. */
export const quickStopCount = (script) => {
  const ids = quickSteps(script)
  return ids.length ? ids.length + (list(script?.steps).some((s) => s?.kind === 'finale') ? 1 : 0) : 0
}

/**
 * Whether a published course offers its quick run: the run is stored with it (quick: true on its script's steps, which
 * the library scripts mark and the publisher writes from the compiler's taught pick). A course published before quick
 * runs marks none and offers none until it is published again (quickTour plays nothing for it either).
 */
export const offersQuick = (script) => markedQuick(script).length > 0

/**
 * Whether the course page's main button opens the quick run (course funnel 2026-12-13: no learner has ever finished a
 * course, and most stop at the first stop). settings: Meteor.settings. Off unless settings.public.learn.quickFirst is
 * true. On: for a learner who has not started a course that offers a quick run, the filled button is "Quick run, about
 * 10 minutes" and "Full course" is the outlined button beside it, one click away. Nothing else changes: the run is the
 * same, its progress carries into the full course, and the badge still needs the full course.
 */
export const quickFirst = (settings) => settings?.public?.learn?.quickFirst === true

/** Where a course's quick run plays (the player's ?run=quick). */
export const quickRunPath = (slug) => `/library/${encodeURIComponent(String(slug ?? ''))}/play?run=quick`
/**
 * The player's address naming stop `stopId` (?step=, every other parameter kept: ?run=quick stays), so Back, a reload
 * and a shared link come back to it; the quick run's finale too, once its finish line shows. `pathname` and `search`
 * window.location's. → the address, or null when it already names that stop or the id is not a stop id.
 */
export function stopUrl(pathname, search, stopId) {
  const id = typeof stopId === 'string' ? stopId : ''
  if (!/^[A-Za-z0-9_.~-]{1,120}$/.test(id)) return null
  const params = new URLSearchParams(String(search || ''))
  if (params.get('step') === id) return null
  params.set('step', id)
  return `${String(pathname || '')}?${params.toString()}`
}
/** Where the full course goes on from the quick run: the stop the badge still needs first, else the course's start. */
export function fullCoursePath(slug, stopId = null) {
  const at = typeof stopId === 'string' && /^[A-Za-z0-9_.~-]{1,120}$/.test(stopId) ? `?step=${encodeURIComponent(stopId)}` : ''
  return `/library/${encodeURIComponent(String(slug ?? ''))}/play${at}`
}
/** The quick run's full address on `origin`, or null for a course with none. */
export function quickRunUrl(origin, slug, script) {
  if (!slug || !quickSteps(script).length) return null
  return `${String(origin || '').replace(/\/$/, '')}${quickRunPath(slug)}`
}

/** Whether the player was asked for the quick run (?run=quick). */
export const asksQuick = (search) => {
  try { return new URLSearchParams(String(search || '')).get('run') === 'quick' } catch { return false }
}

/**
 * A library script's steps with its quick run marked (quick: true on each of `ids`, never the finale). Throws when an
 * id names no step of the script, so a renamed step cannot quietly drop out of the run.
 */
export function quickRun(steps, ids) {
  const want = new Set(list(ids))
  const have = new Set(list(steps).filter(plain).map((s) => s.id))
  const missing = [...want].filter((id) => !have.has(id))
  if (missing.length) throw new Error(`quickRun: no step called ${missing.join(', ')} in this script.`)
  return list(steps).map((s) => (plain(s) && want.has(s.id) && s.kind !== 'finale' ? { ...s, quick: true } : s))
}
