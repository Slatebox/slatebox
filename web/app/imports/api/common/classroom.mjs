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
import { namePart } from './person-name.mjs'
import { STUDENT_NO_APPS, isStudentAccount } from './student-account.mjs'

export const STUDENT_LOCKS = Object.freeze({
  agents: 'Agents are off for student accounts. Your teacher or school can turn chosen ones on.',
  publish: 'Student accounts cannot publish slates or make public links.',
  publicLink: 'Student accounts cannot make public links.',
  outsideInvite: 'Student accounts cannot invite people. Ask your teacher.',
  apiTokens: 'Student accounts cannot make API, MCP or CLI tokens.',
  mcp: STUDENT_NO_APPS,
  payments: 'Student accounts cannot buy anything.',
  live: 'Slatebox Live is off for student accounts.',
  makeTeam: 'Student accounts cannot make teams.',
  analytics: 'Student accounts are left out of usage counts.',
  outsideSearch: 'Searching for pictures and icons is off for student accounts. Use the built-in shapes and icons.',
  makePictures: 'Making pictures is off for student accounts. Upload a picture instead.',
  buildCourses: 'Building courses is off for student accounts. Ask your teacher.',
  copyCourses: 'This course keeps its answers for teachers. You can take it here.',
  answerPackages: 'This file keeps its answers for teachers. You can open it here.',
})
export const CAPABILITIES = Object.freeze(Object.keys(STUDENT_LOCKS))
/** What a student reads where an app (ChatGPT, Claude, the command line) asks to work as them (OAuthConsent.jsx, DeviceSignIn.jsx, server/oauth). */
export const STUDENT_APP_ASKS = 'School accounts can\'t connect apps. Ask your teacher if you need this.'

// The membership roles that keep a person out of the team's team-wide reads.
export const NARROW_ROLES = Object.freeze(['student', 'coteacher'])

export { isStudentAccount }

/** Whether the person is a student: a student account, or somebody who joined a class with an account of their own. */
export const isStudentAnywhere = (user) => isStudentAccount(user) || (Array.isArray(user?.teams) && user.teams.some((team) => team?.role === 'student' && team.disabled !== true))

/** The account's age band ('under13' | '13-17' | 'adult' | 'unknown'); unknown for a student with none. */
export const ageBandOfAccount = (user) => (isStudentAccount(user) ? user.classroom.ageBand || 'unknown' : 'adult')

// The sign-in services a student 13 or over may link to their class account, when their school allows it
// (rosters.setPolicy studentSignIn, kept on the account as classroom.signIn). Never under 13, never another service.
export const STUDENT_SIGN_IN_SERVICES = Object.freeze(['google', 'microsoft'])
export const STUDENT_SIGN_IN_WORDS = Object.freeze({
  under13: 'Students under 13 sign in with their sign-in card or their school\'s sign-in.',
  notAllowed: 'Your school has not turned on Google or Microsoft sign-in for students. Use your sign-in card or your school\'s sign-in.',
  service: 'Student accounts can link only Google or Microsoft sign-in.',
})

/**
 * Why a student account may not link (or sign in with) this Google, Microsoft or other sign-in, or null.
 * Anyone who is not a student: null. A student: only Google or Microsoft, only 13 or over (an unknown age counts
 * as under 13), and only while their school allows it.
 */
export function studentSignInRefusal(user, service) {
  if (!isStudentAccount(user)) return null
  if (!STUDENT_SIGN_IN_SERVICES.includes(service)) return STUDENT_SIGN_IN_WORDS.service
  if (!['13-17', 'adult'].includes(ageBandOfAccount(user))) return STUDENT_SIGN_IN_WORDS.under13
  if (user.classroom.signIn !== true) return STUDENT_SIGN_IN_WORDS.notAllowed
  return null
}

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
  const first = namePart(profile.firstName)
  const initial = [...namePart(profile.lastName)][0]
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
