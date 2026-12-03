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

// Held back from the PUBLIC library until the guided course player ships (owner, 2026-12-03: both use the old
// free-canvas Start course flow): the startup seed leaves
// these out, so a held course already published is unpublished (course-pack.mjs, never deleted). The course itself
// stays here and in the tests; drop its slug from HELD_LIBRARY_COURSES to publish it.
// AI 2010-2026 is unheld with the guided course player (TEST for the owner's look; PROD only once the owner OKs it,
// 2026-12-03). Security awareness basics stays held: it has no player script yet.
export const HELD_LIBRARY_COURSES = Object.freeze(new Set(['security-awareness']))
export const SEEDED_LIBRARY_COURSES = Object.freeze(LIBRARY_COURSES.filter((entry) => !HELD_LIBRARY_COURSES.has(entry.slug)))
