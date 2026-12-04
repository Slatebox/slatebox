// The courses Slatebox puts in the library (Slatebox Learn): server/learn/course-pack.mjs seeds each at every start as
// builtin-course-<slug>, kind course, origin builtin. Start course (library.fork) makes a project of the person's own
// with the course on it, the same course an author builds with the agent; Preview reads it without a copy.
//
// An entry: { slug, title (<= 80), summary (<= 160), description (<= 2000), course: { title, summary, level, minutes,
// completion: { passMark }, badge: { name, color, criteria }, recertMonths }, steps }. A step:
//   read      { stepId, kind, title, notes: [text], facts: [{ id, text, source, check }], after: [text], parentStepId?, when? }
//             (on its slate: the notes, then a note per fact with its source, then the after notes)
//   present   { stepId, kind, title, intro, closing, eras: [{ id, heading }] }: its drill-ins are the read steps whose
//             parentStepId it is, in date order, each with `era`, `when` and a one-line `short`
//   check     { stepId, kind, title, passMark, questions }: buildQuizBoard's questions, each naming the fact it tests
//             (factId); the answers go to the key store when a person starts the course, never onto the slate
//   exercise  { stepId, kind, title, required?, exercise: { template, mode, minPeople, title, prompt, roles, injects } }:
//             the injects stay on the server until the facilitator reveals each one
// Every fact has the http(s) page it comes from, and `check`, a phrase copied from that page when it was written
// (scripts/learn-course-sources.mjs looks for it again). Copy rules: plain words, US spelling, "agent" not "AI" (except
// where AI is the subject), no ALL-CAPS placeholder words.
import { AI_2010_2026 } from './ai-2010-2026.mjs'
import { SECURITY_AWARENESS } from './security-awareness.mjs'

export const LIBRARY_COURSES = Object.freeze([AI_2010_2026, SECURITY_AWARENESS])

// Where each course sits in the public course catalog (public-catalog.mjs): one of the 12 topics (course-topics.mjs) and
// up to 5 tags. Kept beside the entries, not in them, so a catalog change never makes a new course version.
export const LIBRARY_COURSE_CATALOG = Object.freeze({
  'ai-2010-2026': Object.freeze({ topic: 'ai', tags: Object.freeze(['history', 'machine-learning', 'agents']) }),
  'security-awareness': Object.freeze({ topic: 'technology', tags: Object.freeze(['security', 'phishing', 'passwords']) }),
})

// Held back from the PUBLIC library on production (and on a self-hosted server) until the owner says so (owner,
// 2026-12-04: the AI course ships, it plays as a course slate; Security awareness stays held until it passes a full walk): the startup seed there leaves these out, so a held course already
// published is unpublished (course-pack.mjs, never deleted). A preview server (dev, test, stage) seeds every course,
// so both play end to end as course slates before they reach anyone else. The course itself stays here and in the
// tests; drop its slug from HELD_LIBRARY_COURSES to publish it on production too.
export const HELD_LIBRARY_COURSES = Object.freeze(new Set(['security-awareness']))
/** The servers that seed held courses too: previews, never production or a self-hosted server. */
export const PREVIEW_ENVS = Object.freeze(new Set(['dev', 'test', 'stage']))
/** The courses a server seeds, by its settings.public.env: every course on a preview, the unheld ones elsewhere. */
export function seededLibraryCourses(env) {
  return Object.freeze(PREVIEW_ENVS.has(env) ? [...LIBRARY_COURSES] : LIBRARY_COURSES.filter((entry) => !HELD_LIBRARY_COURSES.has(entry.slug)))
}
/** What production seeds. */
export const SEEDED_LIBRARY_COURSES = seededLibraryCourses('prod')
