// "Continue where you left off" (Slatebox Learn): the entries the course page and Library show for the library courses
// a learner has started and not finished (in-flight.mjs), read from learn.myEnrollments (enrollments.mjs mine: each
// course's place as course-resume.mjs continuePlace names it: the era and the stop). Pure, for the browser and node.
// An entry opens the player with no step: the player picks up from the enrollment itself (its stop and its camera), on
// any device, as a guest or a member.
import { inFlight } from './in-flight.mjs'
import { afterQuickWords, resumeHref, resumeWords, stepsWords } from './course-finish.mjs'
import { plainColors } from '../svg-values.mjs'

/** "5 of 7 steps done. Next: Check: after": what the badge has and what comes next, by name (`named`: it is said already). */
export const stepsLine = (c, { named = false } = {}) => { const steps = stepsWords(c); return steps ? `${steps} done.${c.next && !named ? ` Next: ${String(c.next).slice(0, 120)}` : ''}` : '' }

/**
 * The entries to show, newest first: unfinished courses with a place (a course never opened has nowhere to continue
 * from, a finished one is reviewed from its page). `itemId` keeps only that course (its own page); `limit` caps them.
 * `resume`: "Pick up where you left off: 7 stops to the finish" (course-finish.mjs resumeWords, from the server's count),
 * and `to` opens the run that finish belongs to (the quick run for a learner taking it).
 * → [{ itemId, slug, title, percent, line, era, span, stop, palette, step, along, resume, left, to, afterQuick? }]
 */
export function continueEntries(courses = [], { itemId = null, limit = 3 } = {}) {
  return (Array.isArray(courses) ? courses : [])
    .filter((c) => inFlight(c) && (!itemId || c.itemId === itemId || c.slug === itemId))
    .sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0))
    .slice(0, Math.max(0, limit))
    .map((c) => ({ c, after: afterQuickWords(c.finish) }))
    .map(({ c, after }) => ({
      itemId: c.itemId, slug: c.slug || c.itemId, title: c.title || 'Course', percent: Math.max(0, Math.min(100, Math.round(Number(c.percent) || 0))),
      line: c.place.text, era: c.place.era?.title || '', span: after ? '' : c.place.era?.span || '', stop: c.place.stop || '', palette: plainColors(c.place.palette),
      // where they are along the course, in the course bar's own words: "Stop 31 of 70" (steps are what the badge counts:
      // `steps`, and the card's track; a course read without its count: how far the stop is); after the quick run
      // (its finale saved as the place) the stop the full course goes on at, never "Step 44 of 44" (afterQuickWords)
      step: after || (Number.isInteger(c.place.index) && c.place.of ? `Stop ${c.place.index + 1} of ${c.place.of}` : ''),
      ...(after && { afterQuick: true }),
      steps: stepsLine(c, { named: Boolean(after) }),
      along: c.required > 0 && Number.isFinite(c.done) ? Math.round(Math.min(1, c.done / c.required) * 100) : Number.isInteger(c.place.index) && c.place.of ? Math.round(((c.place.index + 1) / c.place.of) * 100) : 0,
      // how far the nearest finish is (the server's count: course-quick-resume.mjs finishLeft), and the run it is in
      resume: resumeWords(c.finish), left: Number.isInteger(c.finish?.left) ? c.finish.left : null,
      to: resumeHref(c.slug || c.itemId, c.finish),
    }))
}

/** What a screen reader hears for an entry (the card is one link). */
export const continueLabel = (entry) => `Continue where you left off in ${entry.title}: ${entry.line}${entry.step ? `, ${entry.afterQuick ? entry.step : entry.step.toLowerCase()}` : ''}, ${entry.steps ? entry.steps.replace(/\.$/, '') : `${entry.percent}% done`}${entry.left ? `, ${entry.left} ${entry.left === 1 ? 'stop' : 'stops'} to the finish` : ''}`
