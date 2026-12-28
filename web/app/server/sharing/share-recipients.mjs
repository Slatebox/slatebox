/* eslint-disable no-underscore-dangle, no-await-in-loop, no-restricted-syntax, no-continue */
// Who the Share dialog lists for a slate (slateAccess.recipients): the owner's teammates in the slate's team, to share it with,
// and everyone else who has access by name (onlyTakeOff), whichever team the owner is in now, or none.
// A student account (Slatebox Classes) sees only its teachers and co-teachers, and classmates by first name and last
// initial in a class that allows group work (imports/api/common/classroom.mjs studentSees, classmateName), never the
// rest of the teacher's team. No Meteor: injected stores (MongoDB driver collections).
//   users       Meteor.users (findOne, find().toArray())
//   slates      the slates collection (findOne)
//   identities  rosterIdentities: (connectionId, externalId) → userId, role
//   grants      slateAccess (without it nobody else is listed)
//   classes     rosterClasses: a class's people as external ids (teacherUserId is an account id)
import { classmateName, isStudentAccount, studentSees } from '../../imports/api/common/classroom.mjs'
import { isMemberOf, withMembers } from '../teams/memberships.mjs'
import { GRANT_FIELDS, PERSON_FIELDS, standingGrants } from './named-access.mjs'
import { shownProfile } from '../../imports/api/common/person-name.mjs'

const FIELDS = { 'profile.firstName': 1, 'profile.lastName': 1 }
const SORT = { 'profile.firstName': 1, 'profile.lastName': 1 }

/**
 * The student's classes as studentSees reads them (account ids): [{ teacherIds, coTeacherIds, studentIds, groupWork }].
 * Only classes they sit in now (as roster listClasses: an archived class is left out).
 */
export async function studentClasses({ identities, classes }, userId) {
  const out = []
  const mine = await identities.find({ userId, role: 'student' }).toArray()
  for (const me of mine) {
    const rows = await classes.find({ connectionId: me.connectionId, studentIds: me.externalId, archivedAt: null }).toArray()
    for (const row of rows) {
      const externalIds = [...(row.coTeacherIds || []), ...(row.groupWork === true ? row.studentIds || [] : [])]
      const people = externalIds.length ? await identities.find({ connectionId: me.connectionId, externalId: { $in: externalIds } }).toArray() : []
      const userOf = new Map(people.filter((p) => p.userId).map((p) => [p.externalId, p.userId]))
      const ids = (list) => (list || []).map((id) => (id === me.externalId ? userId : userOf.get(id))).filter(Boolean)
      out.push({
        teacherIds: row.teacherUserId ? [row.teacherUserId] : [],
        coTeacherIds: ids(row.coTeacherIds),
        studentIds: row.groupWork === true ? ids(row.studentIds) : [userId],
        groupWork: row.groupWork === true,
      })
    }
  }
  return out
}

// a classmate, as a student sees them: first name and last initial
function classmateProfile(row) {
  const [first, ...initial] = classmateName(row.profile || {}).split(' ')
  return { firstName: first, lastName: initial.join(' ') }
}

export function createShareRecipients({ users, slates, identities = null, classes = null, grants = null }) {
  /**
   * → [{ _id, profile: { firstName, lastName }, onlyTakeOff? }] the people the owner may pick for this slate, then
   * (onlyTakeOff: true) the others who open it by name: the owner sees them and may take them off, no more. Or [].
   */
  return async function recipients(userId, slateId) {
    if (!userId || typeof slateId !== 'string') return []
    const owner = await users.findOne({ _id: userId }, { projection: { orgId: 1, classroom: 1 } })
    const board = owner && await slates.findOne({ _id: slateId, userId }, { projection: { orgId: 1 } })
    if (!board) return []
    const offered = await teammates(owner, board)
    return [...offered, ...await others(owner, board, new Set([userId, ...offered.map((one) => one._id)]))]
  }

  async function others(owner, board, listed) {
    if (!grants) return []
    const rows = (await grants.find({ slateId: board._id, type: 'private', endedAt: null }, { projection: GRANT_FIELDS }).toArray())
      .filter((row) => row.userId && !listed.has(row.userId) && row.slateAccessPermissionId !== 'NONE')
    if (!rows.length) return []
    const people = await users.find({ _id: { $in: rows.map((row) => row.userId) } }, { projection: { ...FIELDS, ...PERSON_FIELDS }, sort: SORT }).toArray()
    return people.filter((one) => standingGrants(board, rows, one).some((row) => row.userId === one._id))
      .map((one) => ({ _id: one._id, profile: isStudentAccount(owner) ? classmateProfile(one) : shownProfile(one.profile || {}), onlyTakeOff: true }))
  }

  async function teammates(owner, board) {
    const userId = owner._id
    if (!owner.orgId || (board.orgId && board.orgId !== owner.orgId)) return []
    if (!isStudentAccount(owner)) {
      // a roster's holder (roster/service.mjs holderAccount) is nobody to share with
      return users.find(withMembers(owner.orgId, { _id: { $ne: userId }, rosterHolder: { $exists: false } }), { projection: FIELDS, sort: SORT }).toArray()
        .then((people) => people.map((person) => ({ ...person, ...(person.profile && { profile: shownProfile(person.profile) }) })))
    }
    // a student: their teachers and classmates only, as the roster says, and only those in this team
    if (!identities || !classes) return []
    const mine = await studentClasses({ identities, classes }, userId)
    const candidates = [...new Set(mine.flatMap((c) => [...c.teacherIds, ...c.coTeacherIds, ...c.studentIds]))].filter((id) => id !== userId)
    if (!candidates.length) return []
    const rows = await users.find({ _id: { $in: candidates } }, { projection: { ...FIELDS, orgId: 1, teams: 1 }, sort: SORT }).toArray()
    const out = []
    for (const row of rows) {
      if (!isMemberOf(row, owner.orgId)) continue
      const seen = studentSees(userId, row._id, mine)
      if (seen === 'full') out.push({ _id: row._id, profile: shownProfile({ firstName: row.profile?.firstName, lastName: row.profile?.lastName }) })
      else if (seen === 'classmate') out.push({ _id: row._id, profile: classmateProfile(row) })
    }
    return out
  }
}
