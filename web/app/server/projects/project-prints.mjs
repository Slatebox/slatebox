/* eslint-disable no-underscore-dangle */
// What a person's roles in projects rest on, read for many people and projects at once, as a digest to compare: for what is
// open of a project, or of a person's projects (link-protection/live-recheck.mjs), as common/relay-seat-prints.mjs is for what
// is open on a slate. While a digest stays the same, so does every answer worked out from those rows, and nobody is asked.
//
// What is read is what the rule reads:
//   projects/project-access.mjs   the project and its drive, the drive's grants, the person's account and claims
//   roster/staff-reach.mjs        the classes that name them as teacher, their roster rows, a drive owner's account and roster rows
//   roster/departed.mjs           the classes and teams a roster gave them, those rosters, and what they hold of one they left
// One read a collection (projects two, with folders), however many there are; the last line more only for someone a roster lists.
//
// deps: collections (raw driver, or anything with find().toArray()): projects, projectAccess, users, permissions, and the
// roster's identities, classes, connections, with organizations.
import { createHash } from 'node:crypto'
import { hasLeft } from '../roster/departed.mjs'
import { DRIVE_FIELDS, GRANT_FIELDS } from './project-access.mjs'

const ACCOUNT = { orgId: 1, teams: 1, 'classroom.student': 1 }
const CLAIM = { userId: 1, orgId: 1, claimId: 1 }
const ROSTER_ROW = { userId: 1, connectionId: 1, externalId: 1, role: 1, archivedAt: 1, tombstone: 1 }
const CLASS_ROW = { connectionId: 1, teacherUserId: 1, coTeacherIds: 1, projectId: 1, orgId: 1, handingOver: 1, archivedAt: 1 }
const ROSTER = { source: 1, scope: 1, ownerUserId: 1, adminUserIds: 1 }
const TEAM = { 'classroom.teacherId': 1, 'classroom.districtConnectionId': 1 }

const unique = (list) => [...new Set(list.filter(Boolean))]
const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('base64')
const inOrder = (rows) => [...rows].sort((a, b) => (String(a._id) < String(b._id) ? -1 : 1))
function by(rows, keyOf) {
  const out = new Map()
  for (const row of inOrder(rows)) {
    const key = keyOf(row)
    if (!out.has(key)) out.set(key, [])
    out.get(key).push(row)
  }
  return out
}

export function createProjectPrints(collections) {
  const find = async (name, query, projection) => collections[name].find(query, { projection }).toArray()
  const among = async (name, field, ids, projection) => (ids.length ? find(name, { [field]: { $in: ids } }, projection) : [])

  // What people who left a roster still hold of its classes (departed.mjs holds). left: person → { rosters, externalIds }
  async function heldOf(left) {
    const rosters = unique([...left.values()].flatMap((one) => [...one.rosters]))
    if (!rosters.length) return new Map()
    const externalIds = unique([...left.values()].flatMap((one) => one.externalIds))
    const [taught, owned] = await Promise.all([
      externalIds.length ? find('classes', { connectionId: { $in: rosters }, coTeacherIds: { $in: externalIds } }, CLASS_ROW) : [],
      find('projects', { ownerId: { $in: [...left.keys()] }, parentId: null }, { ownerId: 1, orgId: 1 }),
    ])
    const placed = owned.length ? await find('classes', { connectionId: { $in: rosters }, projectId: { $in: owned.map((row) => row._id) } }, CLASS_ROW) : []
    const classIn = by(placed, (row) => row.projectId)
    const ownedBy = by(owned, (row) => row.ownerId)
    return new Map([...left].map(([userId, one]) => [userId, [
      inOrder(taught.filter((row) => row.coTeacherIds?.some((id) => one.externalIds.includes(id)))),
      (ownedBy.get(userId) ?? []).filter((row) => classIn.has(row._id)).map((row) => [row, classIn.get(row._id)]),
    ]]))
  }

  /** list: [{ userId, projectIds }]. → a Map of each of them to its digest. One read that fails fails them all. */
  return async function prints(list) {
    const userIds = unique(list.map((one) => one.userId))
    const projectIds = unique(list.flatMap((one) => one.projectIds))
    const [named, accounts, claims, rows, teaching, teams] = await Promise.all([
      among('projects', '_id', projectIds, DRIVE_FIELDS),
      among('users', '_id', userIds, ACCOUNT),
      among('permissions', 'userId', userIds, CLAIM),
      among('identities', 'userId', userIds, ROSTER_ROW),
      among('classes', 'teacherUserId', userIds, CLASS_ROW),
      among('organizations', 'classroom.teacherId', userIds, TEAM),
    ])
    const project = new Map(named.map((row) => [row._id, row]))
    const roots = await among('projects', '_id', unique(named.map((row) => row.rootId)).filter((id) => !project.has(id)), DRIVE_FIELDS)
    for (const row of roots) project.set(row._id, row)
    const drives = unique(named.map((row) => row.rootId)).map((id) => project.get(id)).filter(Boolean)
    const owners = unique(drives.map((drive) => drive.ownerId)).filter((id) => !userIds.includes(id))
    const staff = rows.filter((row) => row.role !== 'student')
    const rosterIds = unique([...staff, ...teaching].map((row) => row.connectionId).concat(teams.map((team) => team.classroom?.districtConnectionId)))
    const [grants, ownerAccounts, ownerRows, rosters] = await Promise.all([
      // (a project that is gone may have left a grant, which still lists it)
      among('projectAccess', 'projectId', [...drives.map((drive) => drive._id), ...projectIds.filter((id) => !project.has(id))], GRANT_FIELDS),
      among('users', '_id', owners, { 'classroom.student': 1 }),
      among('identities', 'userId', owners, ROSTER_ROW),
      among('connections', '_id', rosterIds, ROSTER),
    ])

    const account = new Map([...ownerAccounts, ...accounts].map((row) => [row._id, row]))
    const rowsOf = by([...rows, ...ownerRows], (row) => row.userId)
    const claimsOf = by(claims, (row) => row.userId)
    const taughtBy = by(teaching, (row) => row.teacherUserId)
    const teamsOf = by(teams, (row) => row.classroom?.teacherId)
    const grantsOf = by(grants, (row) => row.projectId)
    const rosterOf = new Map(rosters.map((row) => [row._id, row]))

    const left = new Map()
    const reach = new Map()
    for (const userId of userIds) {
      const mine = (rowsOf.get(userId) ?? []).filter((row) => row.role !== 'student')
      const taught = new Set((taughtBy.get(userId) ?? []).map((row) => row.connectionId))
      const ids = unique([...mine.map((row) => row.connectionId), ...taught, ...(teamsOf.get(userId) ?? []).map((team) => team.classroom.districtConnectionId)]).sort()
      reach.set(userId, ids.map((id) => rosterOf.get(id) ?? null))
      const gone = ids.filter((id) => hasLeft(rosterOf.get(id), userId, mine, { taught: taught.has(id) }))
      if (gone.length) left.set(userId, { rosters: gone, externalIds: unique(mine.filter((row) => gone.includes(row.connectionId)).map((row) => row.externalId)) })
    }
    const held = await heldOf(left)

    const person = new Map(userIds.map((id) => [id, digest([account.get(id) ?? null, claimsOf.get(id), rowsOf.get(id), taughtBy.get(id), teamsOf.get(id), reach.get(id), held.get(id)])]))
    // each drive's part once, however many people and folders there are
    const ofDrive = new Map(drives.map((drive) => [drive._id, digest([
      drive, grantsOf.get(drive._id), account.get(drive.ownerId)?.classroom?.student === true, rowsOf.get(drive.ownerId),
    ])]))
    const ofProject = (id) => { const row = project.get(id); return row ? [id, row._id === row.rootId ? null : row, ofDrive.get(row.rootId)] : [id, null, grantsOf.get(id)] }
    const placed = new Map(projectIds.map((id) => [id, JSON.stringify(ofProject(id))]))
    return new Map(list.map((one) => [one, digest([person.get(one.userId), [...one.projectIds].sort().map((id) => placed.get(id))])]))
  }
}
