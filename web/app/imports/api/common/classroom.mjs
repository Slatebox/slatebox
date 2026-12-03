// Classroom mode: what a student account may do, and what a student sees of a teacher's team. The
// one rule the server checks (server/roster, the action registry, API tokens, sharing, agents) and
// the app reads to leave out controls a student cannot use. Pure: no Meteor.
//
// A student is an account the school authorized: made by a roster (Clever, ClassLink, OneRoster)
// or added by a teacher to a class (roster photo, typed names) under the teacher's attestation.
// Such an account carries `classroom: { student: true, ageBand, source }`, and its membership of
// each teacher's team carries `role: 'student'`. A co-teacher's membership carries
// `role: 'coteacher'`.
//
// In a teacher's team a student (and a co-teacher) is left out of everything team-wide: the
// teammates list, team grants on projects, the team library, team slates, team chat and
// @-mentions. They see the class projects they hold a grant in ("My classes"), their teachers and
// co-teachers, and classmates by first name and last initial where the class allows group work.

// What a student account may never do (a district may switch chosen agent features back on).
export const STUDENT_LOCKS = Object.freeze({
  agents: 'Agents are off for student accounts. Your teacher or school can turn chosen ones on.',
  publish: 'Student accounts cannot publish slates or make public links.',
  publicLink: 'Student accounts cannot make public links.',
  outsideInvite: 'Student accounts cannot invite people. Ask your teacher.',
  apiTokens: 'Student accounts cannot make API, MCP or CLI tokens.',
  mcp: 'Student accounts cannot connect agents or apps.',
  payments: 'Student accounts cannot buy anything.',
  live: 'Slatebox Live is off for student accounts.',
  makeTeam: 'Student accounts cannot make teams.',
  analytics: '',
})
export const CAPABILITIES = Object.freeze(Object.keys(STUDENT_LOCKS))

// The membership roles that keep a person out of the team's team-wide reads.
export const NARROW_ROLES = Object.freeze(['student', 'coteacher'])

/** Whether the account is a student account (classroom mode). */
export const isStudentAccount = (user) => user?.classroom?.student === true

/** The account's age band ('under13' | '13-17' | 'adult' | 'unknown'); unknown for a student with none. */
export const ageBandOfAccount = (user) => (isStudentAccount(user) ? user.classroom.ageBand || 'unknown' : 'adult')

/**
 * Why the account may not do this, or null.
 *   capability  one of CAPABILITIES
 *   policy      { agents: ['feature', ...] } what the district switched on for students
 *   feature     for 'agents': the agent feature asked for (generation, workshop, ...)
 */
export function classroomRefusal(user, capability, { policy = null, feature = null } = {}) {
  if (!isStudentAccount(user)) return null
  if (!Object.hasOwn(STUDENT_LOCKS, capability)) return null
  if (capability === 'agents') {
    const allowed = Array.isArray(policy?.agents) ? policy.agents : Array.isArray(user.classroom.agents) ? user.classroom.agents : []
    if (feature && allowed.includes(feature)) return null
  }
  return STUDENT_LOCKS[capability] || 'Student accounts cannot do this.'
}

/** The role a membership entry gives in a team: 'student', 'coteacher' or null (a full member). */
export function membershipRoleIn(user, orgId) {
  if (!user || !orgId) return null
  const entry = (Array.isArray(user.teams) ? user.teams : []).find((m) => m?.orgId === orgId && m.disabled !== true)
  return entry && NARROW_ROLES.includes(entry.role) ? entry.role : null
}

/** Whether the account sees orgId's team-wide things (teammates, team grants, team library, team slates). */
export const seesTeamWide = (user, orgId) => !membershipRoleIn(user, orgId)

/** The teams whose team-wide grants reach the account: its memberships less the narrow ones. */
export function teamGrantOrgIds(user, orgIds = []) {
  return orgIds.filter((orgId) => seesTeamWide(user, orgId))
}

/** How a student is shown to another student: first name and last initial. */
export function classmateName(profile = {}) {
  const first = String(profile.firstName || '').trim()
  const initial = [...String(profile.lastName || '').trim()][0]
  return [first, initial && `${initial.toUpperCase()}.`].filter(Boolean).join(' ') || 'Classmate'
}

/**
 * What a student may see of another person in their teacher's team:
 *   'full'      their teacher or a co-teacher of one of their classes (name as given)
 *   'classmate' a classmate in a class that allows group work (first name, last initial)
 *   null        nobody else
 *   classes     the viewer's classes: [{ teacherIds, coTeacherIds, studentIds, groupWork }] (user ids)
 */
export function studentSees(viewerId, personId, classes = []) {
  let seen = null
  for (const cls of classes) {
    if (!(cls.studentIds || []).includes(viewerId)) continue
    if ((cls.teacherIds || []).includes(personId) || (cls.coTeacherIds || []).includes(personId)) return 'full'
    if (cls.groupWork && (cls.studentIds || []).includes(personId) && personId !== viewerId) seen = 'classmate'
  }
  return seen
}
