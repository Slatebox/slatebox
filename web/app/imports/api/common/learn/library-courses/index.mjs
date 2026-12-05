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
import { SECURITY_AWARENESS_WALKED } from './security-awareness.walked.mjs'
import { AI_2010_2026_WALKED } from './ai-2010-2026.walked.mjs'
import { AI_LITERACY_AT_WORK } from './ai-literacy-at-work.mjs'
import { GIT_FOR_TEAMS } from './git-for-teams.mjs'
import { BACKPROP_FROM_SCRATCH } from './backprop-from-scratch.mjs'
import { GPT_FROM_SCRATCH } from './gpt-from-scratch.mjs'
import { TRANSFORMER_VISUALLY } from './transformer-visually.mjs'

export const LIBRARY_COURSES = Object.freeze([AI_2010_2026, SECURITY_AWARENESS, AI_LITERACY_AT_WORK, GIT_FOR_TEAMS, BACKPROP_FROM_SCRATCH, GPT_FROM_SCRATCH, TRANSFORMER_VISUALLY])

// Where each course sits in the public course catalog (public-catalog.mjs): one of the 12 topics (course-topics.mjs) and
// up to 5 tags. Kept beside the entries, not in them, so a catalog change never makes a new course version.
export const LIBRARY_COURSE_CATALOG = Object.freeze({
  'ai-2010-2026': Object.freeze({ topic: 'ai', tags: Object.freeze(['history', 'machine-learning', 'agents']) }),
  'security-awareness': Object.freeze({ topic: 'technology', tags: Object.freeze(['security', 'phishing', 'passwords']) }),
  'ai-literacy-at-work': Object.freeze({ topic: 'ai', tags: Object.freeze(['eu-ai-act', 'compliance', 'ai-literacy']) }),
  'git-for-teams': Object.freeze({ topic: 'technology', tags: Object.freeze(['git', 'version-control', 'code-review']) }),
  'backprop-from-scratch': Object.freeze({ topic: 'ai', tags: Object.freeze(['neural-networks', 'backpropagation', 'python']) }),
  'gpt-from-scratch': Object.freeze({ topic: 'ai', tags: Object.freeze(['transformers', 'llm', 'python']) }),
  'transformer-visually': Object.freeze({ topic: 'ai', tags: Object.freeze(['transformers', 'llm', 'attention', 'visualization']) }),
})

// Held back from the PUBLIC library on production (and on a self-hosted server) until the owner says so (owner,
// 2026-12-04: both courses ship as course slates; each passed a full walk to a claimed badge on TEST): the first two are not held. The startup seed there leaves these out, so a held course already
// published is unpublished (course-pack.mjs, never deleted). A preview server (dev, test, stage) seeds every course,
// so both play end to end as course slates before they reach anyone else. The course itself stays here and in the
// tests; drop its slug from HELD_LIBRARY_COURSES to publish it on production too.
// The first catalog courses (catalog plan 2026-12-05: E1 AI literacy at work, C-A1 Git for teams) are TEST and preview
// only: built on the camera 2 journeys, walked to a badge in the player harness, held from production until the owner
// OKs them.
// The deep AI track (catalog plan AI-1, 2026-12-05: Backprop from scratch, Build a GPT from scratch) is TEST and preview only
// in the same way: MIT code on code cards and embedded lectures, walked to a badge in the player harness, held until the owner
// OKs it. Its third course (AI top 10, course 3: Inside a transformer, visually; llm-viz's MIT code on code cards and
// 3Blue1Brown's chapters embedded) is held the same way.
export const HELD_LIBRARY_COURSES = Object.freeze(new Set(['ai-literacy-at-work', 'git-for-teams', 'backprop-from-scratch', 'gpt-from-scratch', 'transformer-visually']))
/**
 * A course whose newest version waits for its own full walk on TEST: production and self-hosted servers keep seeding
 * the version that walked (frozen beside it), previews seed the newest. Both round 2 reworks are held here (the AI
 * course's spectrums, estimates, timelines and pipelines; Security awareness's first guided script, with an estimate,
 * pipelines and a tree) until each walks to a claimed badge on TEST, answered in the course player by drag and by
 * keyboard; then drop its entry (and its .walked file once no test reads it).
 */
export const WALKED_LIBRARY_VERSIONS = Object.freeze({ 'ai-2010-2026': AI_2010_2026_WALKED, 'security-awareness': SECURITY_AWARENESS_WALKED })
/** The servers that seed held courses too: previews, never production or a self-hosted server. */
export const PREVIEW_ENVS = Object.freeze(new Set(['dev', 'test', 'stage']))
/**
 * Whether the course player answers round 2 boards (timelines, estimates, spectrums, rankings, trees, pipelines and
 * check groups): it sends their answers, shows the truth the server releases, and passes class tallies and an earlier
 * spectrum answer. It does (the player unit, 2026-12-04: both reworks walk to a claimed badge in the player harness),
 * so previews (TEST among them) seed the reworks. Production and self-hosted servers still seed the walked versions
 * (WALKED_LIBRARY_VERSIONS) until the owner says so: this switch never reaches them.
 */
export const ROUND2_PLAYER_READY = true
/**
 * The courses a server seeds, by its settings.public.env: every course at its newest on a preview (once the player
 * answers round 2 boards); elsewhere the unheld ones, each at its walked version when its newest still waits for a walk.
 */
export function seededLibraryCourses(env, { round2Player = ROUND2_PLAYER_READY } = {}) {
  // with the switch off a preview seeds only what the classic player can answer: the walked versions (a course with no
  // walked version, built on round 2 boards from the start, waits for the switch)
  if (PREVIEW_ENVS.has(env)) return Object.freeze(round2Player ? [...LIBRARY_COURSES] : LIBRARY_COURSES.filter((entry) => WALKED_LIBRARY_VERSIONS[entry.slug]).map((entry) => WALKED_LIBRARY_VERSIONS[entry.slug]))
  return Object.freeze(LIBRARY_COURSES.filter((entry) => !HELD_LIBRARY_COURSES.has(entry.slug)).map((entry) => WALKED_LIBRARY_VERSIONS[entry.slug] ?? entry))
}
/** What production seeds. */
export const SEEDED_LIBRARY_COURSES = seededLibraryCourses('prod')
