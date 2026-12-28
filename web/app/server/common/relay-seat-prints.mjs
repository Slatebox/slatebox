// The access fields a set of seats depends on (relay-seats.mjs), as text to compare: one query a
// collection for all of them, by id. What the slate rule reads is here (slate-open-role.mjs,
// native-slate-save.mjs, projects/project-access.mjs); what is left out (a password entered, a
// visitor's admission) only ever gives access, or is asked again within a minute (a recipe's public link: relay-seats-meteor.js).
//
// collections: raw MongoDB collections { slates, slateAccess, projects, projectAccess, users, permissions, apiTokens,
// arrivals (by which project link someone came: projects/arrivals.mjs) }, and,
// for the school roster rule (roster/staff-reach.mjs), { identities, classes }: the roster rows of the viewer and of the
// slate's owner, and the row of a class whose project holds the slate. A roster's change shows in those even when the mark
// it puts on slates (sharingRevision) never reaches this server.
import { COURSE_MARK_FIELDS } from '../learn/course-mark.mjs'
import { GRANT_FIELDS } from '../sharing/named-access.mjs'
import { arrivalId, arrivalPrint } from '../projects/arrivals.mjs'

const SLATE = {
  userId: 1, orgId: 1, projectId: 1, shareId: 1, sharingRevision: 1, 'options.id': 1, 'options.url_name': 1,
  'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1, ...COURSE_MARK_FIELDS, 'creative.model.kind': 1,
}
const DRIVE = { ownerId: 1, orgId: 1, rootId: 1, parentId: 1, sharingRevision: 1, lastTerm: 1, recipesPaused: 1, roster: 1 }
const GRANT = { ...GRANT_FIELDS, guard: 1 }
const PROJECT_GRANT = { projectId: 1, kind: 1, userId: 1, orgId: 1, role: 1, accessKey: 1 }
const USER = { orgId: 1, teams: 1, isMasterUser: 1, isDisabled: 1, isAnonymous: 1, apartAt: 1, 'classroom.student': 1, 'services.resume.loginTokens.hashedToken': 1 }
const ROSTER_ROW = { userId: 1, connectionId: 1, role: 1, archivedAt: 1, tombstone: 1 }
const CLASS_ROW = { teacherUserId: 1, connectionId: 1, archivedAt: 1 }

const rowsBy = (rows, key) => {
  const out = new Map()
  for (const row of rows) {
    const id = row[key]
    if (!out.has(id)) out.set(id, [])
    out.get(id).push(row)
  }
  for (const list of out.values()) list.sort((a, b) => (String(a._id) < String(b._id) ? -1 : 1))
  return out
}
const unique = (list) => [...new Set(list.filter(Boolean))]

export function createSeatPrints(collections, { now = () => new Date() } = {}) {
  const find = (name, field, ids, projection) => (ids.length && collections[name] ? collections[name].find({ [field]: { $in: ids } }, { projection }).toArray() : Promise.resolve([]))
  return async function prints(seats) {
    // no seats: one small read all the same, so that the caller learns whether the database answers
    if (!seats.length) { await collections.slates.findOne({}, { projection: { _id: 1 } }); return new Map() }
    const slateIds = unique(seats.map((seat) => seat.slateId))
    const userIds = unique(seats.map((seat) => seat.ask.userId))
    const [slates, grants, users, claims, tokens] = await Promise.all([
      find('slates', '_id', slateIds, SLATE),
      find('slateAccess', 'slateId', slateIds, GRANT),
      find('users', '_id', userIds, USER),
      find('permissions', 'userId', userIds, { userId: 1, orgId: 1, claimId: 1 }),
      find('apiTokens', '_id', unique(seats.map((seat) => seat.ask.tokenId)), { revokedAt: 1 }),
    ])
    const folders = await find('projects', '_id', unique(slates.map((slate) => slate.projectId)), DRIVE)
    const roots = unique(folders.map((folder) => folder.rootId))
    const owners = unique(slates.map((slate) => slate.userId)).filter((id) => !userIds.includes(id))
    const rootOf = new Map(folders.map((folder) => [folder._id, folder.rootId]))
    const driveOf = new Map(slates.map((slate) => [slate._id, rootOf.get(slate.projectId)]))
    const arrivalOf = ({ slateId, ask: { userId, tokenId } }) => (userId && !tokenId && driveOf.get(slateId) ? arrivalId(userId, driveOf.get(slateId)) : null)
    const [drives, projectGrants, ownerAccounts, rosterRows, arrivals] = await Promise.all([
      find('projects', '_id', roots.filter((id) => !folders.some((folder) => folder._id === id)), DRIVE),
      find('projectAccess', 'projectId', roots, PROJECT_GRANT),
      find('users', '_id', owners, { 'classroom.student': 1 }),
      find('identities', 'userId', unique([...userIds, ...slates.map((slate) => slate.userId)]), ROSTER_ROW),
      find('arrivals', '_id', unique(seats.map(arrivalOf)), { digest: 1, at: 1 }),
    ])
    const classIds = unique([...folders, ...drives].map((one) => one.roster?.classId))
    const classRows = await find('classes', '_id', classIds, CLASS_ROW)
    const by = {
      slate: rowsBy(slates, '_id'), grants: rowsBy(grants, 'slateId'), user: rowsBy(users, '_id'), claims: rowsBy(claims, 'userId'),
      token: rowsBy(tokens, '_id'), project: rowsBy([...folders, ...drives], '_id'), projectGrants: rowsBy(projectGrants, 'projectId'),
      owner: rowsBy([...ownerAccounts, ...users], '_id'), roster: rowsBy(rosterRows, 'userId'), class: rowsBy(classRows, '_id'), arrival: rowsBy(arrivals, '_id'),
    }
    const at = now()
    // each slate's part once, however many people are on it
    const ofSlate = new Map(slateIds.map((id) => {
      const slate = by.slate.get(id)?.[0] ?? null
      const folder = by.project.get(slate?.projectId)?.[0] ?? null
      const drive = by.project.get(folder?.rootId)?.[0] ?? null
      const school = [by.owner.get(slate?.userId)?.[0]?.classroom?.student === true, by.roster.get(slate?.userId), by.class.get((drive || folder)?.roster?.classId)]
      return [id, JSON.stringify([slate, by.grants.get(id), folder, drive, by.projectGrants.get(drive?._id), school])]
    }))
    return new Map(seats.map((seat) => {
      const { userId, login, tokenId } = seat.ask
      const user = by.user.get(userId)?.[0]
      const { services, ...account } = user ?? {}
      const signedIn = !login || Boolean(services?.resume?.loginTokens?.some((one) => one.hashedToken === login))
      return [seat, JSON.stringify([ofSlate.get(seat.slateId), user ? account : null, by.claims.get(userId), signedIn, by.token.get(tokenId), by.roster.get(userId), arrivalPrint(by.arrival.get(arrivalOf(seat))?.[0], at)])]
    }))
  }
}
