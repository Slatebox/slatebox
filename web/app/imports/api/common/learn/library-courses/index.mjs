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
import { INCIDENT_RESPONSE } from './incident-response.mjs'
import { RANSOMWARE_TABLETOP } from './ransomware-tabletop.mjs'
import { AI_LITERACY_AT_WORK } from './ai-literacy-at-work.mjs'
import { GIT_FOR_TEAMS } from './git-for-teams.mjs'
import { SECURE_YOUR_STARTUP } from './secure-your-startup.mjs'
import { THREAT_MODELING_AS_A_TEAM } from './threat-modeling-as-a-team.mjs'
import { PERSONAL_DATA_AT_WORK } from './personal-data-at-work.mjs'
import { ACCESSIBILITY_FOR_PRODUCT_TEAMS } from './accessibility-for-product-teams.mjs'
import { BACKPROP_FROM_SCRATCH } from './backprop-from-scratch.mjs'
import { GPT_FROM_SCRATCH } from './gpt-from-scratch.mjs'
import { TRANSFORMER_VISUALLY } from './transformer-visually.mjs'
import { TOKENIZER_FROM_SCRATCH } from './tokenizer-from-scratch.mjs'
import { BIGRAMS_TO_MLP } from './bigrams-to-mlp.mjs'
import { EVALS_FOR_LLM_APPS } from './evals-for-llm-apps.mjs'
import { CHECK_BEFORE_YOU_SHARE } from './check-before-you-share.mjs'
import { AGENTS_ON_YOUR_CANVAS } from './agents-on-your-canvas.mjs'
import { YOUR_FIRST_WEEK_HERE } from './your-first-week-here.mjs'

export const LIBRARY_COURSES = Object.freeze([AI_2010_2026, SECURITY_AWARENESS, INCIDENT_RESPONSE, RANSOMWARE_TABLETOP, AI_LITERACY_AT_WORK, GIT_FOR_TEAMS, SECURE_YOUR_STARTUP, THREAT_MODELING_AS_A_TEAM, PERSONAL_DATA_AT_WORK, ACCESSIBILITY_FOR_PRODUCT_TEAMS, BACKPROP_FROM_SCRATCH, GPT_FROM_SCRATCH, TRANSFORMER_VISUALLY, TOKENIZER_FROM_SCRATCH, BIGRAMS_TO_MLP, EVALS_FOR_LLM_APPS, CHECK_BEFORE_YOU_SHARE, AGENTS_ON_YOUR_CANVAS, YOUR_FIRST_WEEK_HERE])

// Where each course sits in the public course catalog (public-catalog.mjs): one of the 12 topics (course-topics.mjs) and
// up to 5 tags. Kept beside the entries, not in them, so a catalog change never makes a new course version.
export const LIBRARY_COURSE_CATALOG = Object.freeze({
  'ai-2010-2026': Object.freeze({ topic: 'ai', tags: Object.freeze(['history', 'machine-learning', 'agents']) }),
  'security-awareness': Object.freeze({ topic: 'technology', tags: Object.freeze(['security', 'phishing', 'passwords']) }),
  'incident-response': Object.freeze({ topic: 'technology', tags: Object.freeze(['security', 'incident-response', 'nist-csf']) }),
  'ransomware-tabletop': Object.freeze({ topic: 'technology', tags: Object.freeze(['security', 'ransomware', 'tabletop', 'team-exercise']) }),
  'ai-literacy-at-work': Object.freeze({ topic: 'ai', tags: Object.freeze(['eu-ai-act', 'compliance', 'ai-literacy']) }),
  'git-for-teams': Object.freeze({ topic: 'technology', tags: Object.freeze(['git', 'version-control', 'code-review']) }),
  'secure-your-startup': Object.freeze({ topic: 'business', tags: Object.freeze(['security', 'startups', 'compliance', 'ransomware']) }),
  'threat-modeling-as-a-team': Object.freeze({ topic: 'technology', tags: Object.freeze(['security', 'threat-modeling', 'team-exercise']) }),
  'personal-data-at-work': Object.freeze({ topic: 'business', tags: Object.freeze(['privacy', 'gdpr', 'compliance']) }),
  'accessibility-for-product-teams': Object.freeze({ topic: 'design', tags: Object.freeze(['accessibility', 'product', 'compliance']) }),
  'backprop-from-scratch': Object.freeze({ topic: 'ai', tags: Object.freeze(['neural-networks', 'backpropagation', 'python']) }),
  'gpt-from-scratch': Object.freeze({ topic: 'ai', tags: Object.freeze(['transformers', 'llm', 'python']) }),
  'transformer-visually': Object.freeze({ topic: 'ai', tags: Object.freeze(['transformers', 'llm', 'attention', 'visualization']) }),
  'tokenizer-from-scratch': Object.freeze({ topic: 'ai', tags: Object.freeze(['tokenization', 'llm', 'python']) }),
  'bigrams-to-mlp': Object.freeze({ topic: 'ai', tags: Object.freeze(['language-models', 'neural-networks', 'python']) }),
  'evals-for-llm-apps': Object.freeze({ topic: 'ai', tags: Object.freeze(['evals', 'llm', 'quality', 'agents']) }),
  // the corpus's first items for classroom teachers and new teams (corpus audit 2026-12-08: education share of voice 0%)
  'check-before-you-share': Object.freeze({ topic: 'society', tags: Object.freeze(['education', 'media-literacy', 'lateral-reading', 'teachers', 'misinformation']) }),
  'agents-on-your-canvas': Object.freeze({ topic: 'ai', tags: Object.freeze(['agents', 'mcp', 'approvals', 'security', 'owasp']) }),
  'your-first-week-here': Object.freeze({ topic: 'business', tags: Object.freeze(['onboarding', 'small-business', 'security', 'teams', 'hr']) }),
})

// What to take before a course: pre-reads.mjs (data only, for the course page)
export { LIBRARY_COURSE_PRE_READS } from './pre-reads.mjs'

// Held back from the PUBLIC library on production (and on a self-hosted server) until the owner says so. The startup
// seed there leaves a held course out, so a held course already published is unpublished (course-pack.mjs, never
// deleted). A preview server (dev, test, stage) seeds every course, so each plays end to end as a course slate before it
// reaches anyone else. The course itself stays here and in the tests; add its slug to HELD_LIBRARY_COURSES to hold it,
// drop it to publish it on production too.
// Nothing is held (owner, 2026-12-06: publish everything on TEST): AI from 2010 to 2026 and Security awareness
// (2026-12-04), then the first catalog courses that played on TEST: Incident response for teams and Ransomware tabletop
// (catalog C1 and C2), AI literacy at work (E1) and Git for teams (C-A1); then catalog wave 2 (B1 Secure your startup,
// G1 Threat modeling as a team, F1 Personal data at work, G2 Accessibility for product teams) and the deep AI track
// (Backprop from scratch, Build a GPT from scratch, Inside a transformer, visually), each after its walk on TEST.
export const HELD_LIBRARY_COURSES = Object.freeze(new Set([]))
/**
 * The versions production and self-hosted servers seeded before the owner flipped them to the newest (owner,
 * 2026-12-06: AI from 2010 to 2026 and Security awareness serve the versions TEST serves, no callouts, camera journeys,
 * phone layout, the axis tray triangle, after a fresh full TEST walk and the quality gate). No server seeds them now
 * (seededLibraryCourses); they stay frozen beside the newest because learners enrolled on them keep their history:
 * the course source finds their version (course-import.mjs), compileCourse draws them with their callouts as they
 * walked, and an enrollment on one moves to the newest version on its next open, its place carried along
 * (enrollments.mjs stale). The classic fixture (scripts/fixtures/classic-courses) still reads them.
 */
export const WALKED_LIBRARY_VERSIONS = Object.freeze({ 'ai-2010-2026': AI_2010_2026_WALKED, 'security-awareness': SECURITY_AWARENESS_WALKED })
/** The servers that seed held courses too: previews, never production or a self-hosted server. */
export const PREVIEW_ENVS = Object.freeze(new Set(['dev', 'test', 'stage']))
/**
 * Whether the course player answers round 2 boards (timelines, estimates, spectrums, rankings, trees, pipelines and
 * check groups): it sends their answers, shows the truth the server releases, and passes class tallies and an earlier
 * spectrum answer. It does (the player unit, 2026-12-04: both reworks walk to a claimed badge in the player harness),
 * so previews (TEST among them) seed the reworks. Production and self-hosted servers seed the newest versions too since
 * the owner's flip (2026-12-06); this switch never reaches them.
 */
export const ROUND2_PLAYER_READY = true
/**
 * The courses a server seeds, by its settings.public.env: every course at its newest on a preview (once the player
 * answers round 2 boards); elsewhere the unheld ones at their newest (owner flip 2026-12-06: production no longer keeps
 * the walked versions).
 */
export function seededLibraryCourses(env, { round2Player = ROUND2_PLAYER_READY } = {}) {
  // with the switch off a preview seeds only what the classic player can answer: the walked versions (a course with no
  // walked version, built on round 2 boards from the start, waits for the switch)
  if (PREVIEW_ENVS.has(env)) return Object.freeze(round2Player ? [...LIBRARY_COURSES] : LIBRARY_COURSES.filter((entry) => WALKED_LIBRARY_VERSIONS[entry.slug]).map((entry) => WALKED_LIBRARY_VERSIONS[entry.slug]))
  return Object.freeze(LIBRARY_COURSES.filter((entry) => !HELD_LIBRARY_COURSES.has(entry.slug)))
}
/** What production seeds. */
export const SEEDED_LIBRARY_COURSES = seededLibraryCourses('prod')
