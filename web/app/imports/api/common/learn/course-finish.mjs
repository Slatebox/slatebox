// The course finish line, round 3 (2026-12-13: 23 humans have taken a Slatebox course and none has finished; 5 reached
// stop 8 or later of a 44 to 80 stop course). Pure, light (no layout code: the course page, the library cards and the
// player all read it), for the browser, the server and node tests:
//
//   - stops as a learner counts them (stopGroups, groupedPlace): a badge check of 3 questions is one stop with 3
//     questions, as the quality gate already counts it (course-quick.mjs QUICK_LIMITS.max: 12 stops or fewer). The quick run's bar
//     and poster say "Stop 6 of 10 · question 2 of 3", never "Stop 8 of 15";
//   - how far the badge is, in steps (stepsWords), the one count everything says; what is shared (badgeShare, shareResult)
//     (the end card itself: course-cards.mjs);
//   - coming back (resumeWords): "Pick up where you left off: 7 stops to the finish" on the library card and the
//     course page, from the server's count (course-quick-resume.mjs finishLeft).
//
// UI copy: plain words, US spelling, "agent" not "AI".

import { QUICK_WORDS } from './course-quick.mjs'

/** What the share and the way back say (UI copy). */
export const FINISH_WORDS = Object.freeze({ shared: 'Shared', copied: 'Link copied', resume: 'Pick up where you left off' })

const list = (value) => (Array.isArray(value) ? value : [])
const base = (id) => String(id ?? '').split('~')[0]
const SLUG = /^[A-Za-z0-9_-]{1,120}$/
const STOP = /^[A-Za-z0-9_.~-]{1,120}$/

/**
 * The stop group of each stop of a tour as played: a badge check's later questions ('<step>~q2', …) join the stop of
 * their first question; every other stop is its own group. → [group index per stop]
 */
export function stopGroups(steps) {
  const out = []
  let group = -1
  let last = null
  for (const stop of list(steps)) {
    const id = String(stop?.id ?? '')
    const question = /~q\d+$/.test(id)
    if (!(question && last !== null && base(id) === last)) group += 1
    last = base(id)
    out.push(group)
  }
  return out
}

/** How many stops a learner counts in a tour as played (stopGroups). */
export const groupedCount = (steps) => {
  const groups = stopGroups(steps)
  return groups.length ? groups[groups.length - 1] + 1 : 0
}

/**
 * Where stop `index` is, as a learner counts it: → { index (its group), count (groups in all), part (the question
 * within a check, 0 based), parts (the check's questions; 1 for any other stop) }.
 */
export function groupedPlace(steps, index = 0) {
  const groups = stopGroups(steps)
  if (!groups.length) return { index: 0, count: 0, part: 0, parts: 1 }
  const at = Math.max(0, Math.min(groups.length - 1, Math.floor(Number(index) || 0)))
  const g = groups[at]
  const first = groups.indexOf(g)
  const parts = groups.filter((x) => x === g).length
  return { index: g, count: groups[groups.length - 1] + 1, part: at - first, parts }
}

/** The question line for a stop of a multi-question check ("question 2 of 3"), else ''. */
export const questionWords = ({ part = 0, parts = 1 } = {}) => (parts > 1 ? `question ${part + 1} of ${parts}` : '')

/**
 * Stops left to the finish from stop `index` of a tour as played, as a learner counts them: the groups after the one
 * `index` is in, the finale included. → integer >= 0
 */
export function stopsToFinish(steps, index = 0) {
  const place = groupedPlace(steps, index)
  return place.count ? Math.max(0, place.count - 1 - place.index) : 0
}

/**
 * How far the badge is, the one count the course bar, the finale's card, the end card and My courses all say: "5 of 7
 * steps". Steps, never a percent: "71% of the badge" beside a pass mark of 80% read as a grade not good enough (owner,
 * 2026-12-25). `progress` the server's ({ done, required }). '' before there is any.
 */
export function stepsWords(progress) {
  const of = Math.floor(Number(progress?.required) || 0)
  if (of < 1) return ''
  const done = progress.complete === true ? of : Math.max(0, Math.min(of, Math.floor(Number(progress.done) || 0)))
  return `${done} of ${of} ${of === 1 ? 'step' : 'steps'}`
}

/**
 * What a place line says after the quick run (its finale saved as the place, course-quick-resume.mjs finishLeft
 * quickDone): the stop the full course goes on at ("Next: Passwords and MFA"), else "Continue the full course".
 * Never the finale's own "Step 44 of 44". '' for any other place (the mid-course "Step N of M" stays).
 */
export function afterQuickWords(finish) {
  if (!finish?.quickDone) return ''
  const next = typeof finish.next === 'string' ? finish.next.trim().slice(0, 120) : ''
  return next ? `Next: ${next}` : QUICK_WORDS.continue
}

/** The public address of a course (its page): what a learner shares. */
export function coursePageUrl(origin, slug) {
  const s = String(slug ?? '')
  if (!SLUG.test(s)) return null
  return `${String(origin || '').replace(/\/+$/, '')}/library/${s}`
}

/** What a share says: the result in plain words. */
export const shareText = (title, { quick = false } = {}) => {
  const name = String(title || '').trim().slice(0, 120) || 'a Slatebox course'
  return quick ? `I finished the quick run of ${name} on Slatebox. Try it:` : `I finished ${name} on Slatebox. Try it:`
}

/** An earned badge, shared: its public page (/verify/<id>), whose preview is the badge's own card. */
export const badgeShare = ({ title = '', verifyUrl = null } = {}) => {
  const name = String(title || '').trim().slice(0, 120) || 'a Slatebox course'
  return verifyUrl ? { url: verifyUrl, text: `I earned the badge for ${name} on Slatebox:`, title: name } : null
}

/**
 * Share the result: the system share sheet where there is one (phones), else the link copied. `nav` the browser's
 * navigator. → 'shared' | 'copied' | 'cancelled' | 'failed'
 */
export async function shareResult(share, nav = typeof navigator === 'undefined' ? null : navigator) {
  if (!share?.url) return 'failed'
  if (typeof nav?.share === 'function') {
    try {
      await nav.share({ title: share.title, text: share.text, url: share.url })
      return 'shared'
    } catch (error) {
      if (error?.name === 'AbortError') return 'cancelled'
    }
  }
  try {
    await nav.clipboard.writeText(`${share.text} ${share.url}`)
    return 'copied'
  } catch {
    return 'failed'
  }
}

/**
 * Coming back to a course left mid-way: "Pick up where you left off: 7 stops to the finish". `finish` the server's
 * count (course-quick-resume.mjs finishLeft: { left, run }). → '' without one.
 */
export function resumeWords(finish) {
  const n = Number(finish?.left)
  if (!Number.isInteger(n) || n < 1) return ''
  return `${FINISH_WORDS.resume}: ${n} ${n === 1 ? 'stop' : 'stops'} to the finish`
}

/** Where a course left mid-way picks up: the quick run for a learner whose place is the quick run's, else the course. */
export function resumeHref(slug, finish) {
  const s = encodeURIComponent(String(slug ?? ''))
  return finish?.run === 'quick' ? `/library/${s}/play?run=quick` : `/library/${s}/play`
}
