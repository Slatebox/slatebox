// Google Classroom, connected (building on Share to Classroom): the rules the server, the actions and the
// pages share. No Meteor import: unit-tested with node (scripts/google-classroom.test.mjs). Docs:
// docs/education/google-classroom.md.
//
// A teacher connects Google Classroom on its own consent, one step per job, each asking Google for one
// more scope only when that job is first used (incremental consent):
//   classes     see the teacher's classes                     classroom.courses.readonly
//   roster      bring a class's people in as a Slatebox class  classroom.rosters.readonly
//   coursework  post a slate or a Learn course as an          classroom.coursework.students
//               assignment, and (when turned on) send
//               knowledge-check scores back as draft grades
// No email scope is ever asked for (classroom.profile.emails): a person on a roster is matched to a
// Slatebox account by their Google account id, the same id Google sign-in gives, never by address.
// Students never see any of this: connecting Classroom is for teachers, and sign-in stays openid, email
// and profile (education.mjs).

export const CLASSROOM_SCOPE_BASE = 'https://www.googleapis.com/auth/'
export const CLASSROOM_SCOPES = Object.freeze({
  classes: `${CLASSROOM_SCOPE_BASE}classroom.courses.readonly`,
  roster: `${CLASSROOM_SCOPE_BASE}classroom.rosters.readonly`,
  coursework: `${CLASSROOM_SCOPE_BASE}classroom.coursework.students`,
})
export const CLASSROOM_CAPABILITIES = Object.freeze(Object.keys(CLASSROOM_SCOPES))
export const ALL_CLASSROOM_SCOPES = Object.freeze(Object.values(CLASSROOM_SCOPES))

// What each job needs before it: seeing classes comes first for the other two.
const NEEDS = Object.freeze({ classes: ['classes'], roster: ['classes', 'roster'], coursework: ['classes', 'coursework'] })

/** The Classroom scopes in a granted list (anything else Google added is not Classroom's). */
export const classroomScopesIn = (granted) => (Array.isArray(granted) ? ALL_CLASSROOM_SCOPES.filter((scope) => granted.includes(scope)) : [])

/** Which jobs a granted list allows: { classes, roster, coursework } as true or false. */
export function capabilitiesOf(granted) {
  const have = new Set(classroomScopesIn(granted))
  return Object.fromEntries(CLASSROOM_CAPABILITIES.map((cap) => [cap, NEEDS[cap].every((need) => have.has(CLASSROOM_SCOPES[need]))]))
}

/** The scopes a job still needs, given what was granted ([] when it may run now). */
export function missingScopes(granted, capability) {
  if (!CLASSROOM_CAPABILITIES.includes(capability)) return []
  const have = new Set(classroomScopesIn(granted))
  return NEEDS[capability].map((need) => CLASSROOM_SCOPES[need]).filter((scope) => !have.has(scope))
}

/**
 * What the browser asks Google for when a job needs more: the Classroom scopes already granted plus the
 * ones this job needs, and nothing else. The answer replaces the stored grant, so it carries them all.
 */
export function consentScopes(granted, capability) {
  if (!CLASSROOM_CAPABILITIES.includes(capability)) return []
  const want = new Set([...classroomScopesIn(granted), ...NEEDS[capability].map((need) => CLASSROOM_SCOPES[need])])
  return ALL_CLASSROOM_SCOPES.filter((scope) => want.has(scope))
}

// ---------- posting ----------

export const POST_KINDS = Object.freeze(['slate', 'course'])
export const POST_LIMITS = Object.freeze({ titleChars: 120, instructionsChars: 2000, maxPoints: 1000 })

/** A due date a teacher typed (YYYY-MM-DD, today or later, within two years) → Classroom's dueDate, or null. */
export function dueDateOf(value, now = Date.now()) {
  if (value == null || value === '') return null
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined
  const [year, month, day] = value.split('-').map(Number)
  const at = Date.UTC(year, month - 1, day)
  const date = new Date(at)
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return undefined
  const today = new Date(now)
  const startOfToday = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate())
  if (at < startOfToday - 24 * 60 * 60 * 1000 || at > startOfToday + 2 * 366 * 24 * 60 * 60 * 1000) return undefined
  return { year, month, day }
}

// ---------- grades ----------

/**
 * A learner's grade for a posted course, from their Learn row (learn report: checks[] with score and max):
 * the share of every knowledge-check point they earned, times the assignment's points, rounded to a tenth.
 * null when they have not answered any check (nothing is sent for them).
 */
export function gradeOf(row, maxPoints) {
  const checks = Array.isArray(row?.checks) ? row.checks : []
  const counted = checks.filter((check) => Number.isFinite(Number(check?.max)) && Number(check.max) > 0)
  const answeredChecks = counted.filter((check) => typeof check.score === 'number' && Number.isFinite(check.score) && check.score >= 0)
  const max = counted.reduce((sum, check) => sum + Number(check.max), 0)
  const score = answeredChecks.reduce((sum, check) => sum + Math.min(check.score, Number(check.max)), 0)
  const answered = answeredChecks.length
  if (!answered || !max || !Number.isFinite(maxPoints) || maxPoints <= 0) return null
  return Math.round((score / max) * maxPoints * 10) / 10
}

// ---------- words ----------

export const CLASSROOM_WORDS = Object.freeze({
  name: 'Google Classroom',
  // only what works everywhere Classroom is on: bringing a class in and sending grades say so where offered
  lede: 'See the Google Classroom classes you teach, and post slates and Learn courses to them as assignments.',
  connect: 'Connect Google Classroom',
  consent: Object.freeze({
    classes: 'Google asks you to let Slatebox see your classes.',
    roster: 'Google asks you to let Slatebox see who is in your classes, to bring them in.',
    coursework: 'Google asks you to let Slatebox post assignments to your classes and set their grades.',
  }),
  post: 'Post as an assignment',
  postLede: 'Students get the assignment in Classroom, with a link that opens it in Slatebox.',
  importRoster: 'Bring this class in',
  grades: 'Send scores as draft grades',
  gradesLede: 'Each student\'s knowledge-check score goes to Classroom as a draft grade. You review and return it there.',
  noEmail: 'Slatebox never asks Google for your students\' email addresses.',
  disconnect: 'Disconnect Google Classroom',
  disconnectLede: 'Slatebox forgets the classes you brought in from Google and the assignments it posted for you. Assignments already in Classroom stay there.',
})
