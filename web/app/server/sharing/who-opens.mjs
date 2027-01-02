/* eslint-disable no-underscore-dangle */
// The word a private slate carries (its card, its header: ui/common/slateVisibility.mjs): "Private" only while nobody but
// its owner can open it. It follows the rule every door asks (methods/slate-role.mjs, projects/project-access.mjs) from the
// owner's side: people named on it, its project's link, people and team, and the admins of its team and of its
// project's. Only a word leaves here,
// never who they are, and it opens nothing. No Meteor; who-opens-meteor.js has the real collections.
import { seesTeamWide } from '../../imports/api/common/classroom.mjs'
import { slateVisibility } from '../methods/slate-role.mjs'
import { isMemberOf, MEMBERSHIP_FIELDS, withMembers } from '../teams/memberships.mjs'
import { GRANT_FIELDS, standingGrants } from './named-access.mjs'

const gives = (role) => Boolean(role) && String(role).toLowerCase() !== 'none'
const idsOf = (values) => [...new Set(values.filter((id) => typeof id === 'string' && id))]

/**
 *   slateAccess, projects, projectAccess, users   raw collections
 *   adminsOf(orgId)          → ids of the team's admins
 *   adminReach(id, slates)   → Set of the slate ids an admin's right reaches (roster/staff-reach.mjs allowedSlates)
 *   publicView(slate, drive) → truthy when its recipe opens it to anyone with its link
 */
export function createWhoOpens({ slateAccess, projects, projectAccess, users, adminsOf, adminReach, publicView = async () => null }) {
  const rowsOf = (from, query, projection) => from.find(query, { projection }).toArray()

  /** → Map slate id → 'link' | 'shared' | 'admins' | null, for the private ones of slates ({ _id, userId, orgId, projectId, options }). */
  return async function whoOpens(slates, viewerId) {
    const out = new Map()
    const own = []
    for (const slate of slates || []) {
      if (!slate?._id || slateVisibility(slate) !== 'private') continue
      const mine = Boolean(viewerId) && slate.userId === viewerId
      out.set(slate._id, mine ? null : 'shared') // someone else's: that this person has it says so already
      if (mine) own.push(slate)
    }
    if (!own.length) return out

    // people named on it, while they are in its team
    const named = await rowsOf(slateAccess, { slateId: { $in: own.map((s) => s._id) }, type: 'private', endedAt: null }, GRANT_FIELDS)
    const others = named.filter((row) => row.userId && row.userId !== viewerId && gives(row.slateAccessPermissionId))
    const people = others.length ? new Map((await rowsOf(users, { _id: { $in: idsOf(others.map((row) => row.userId)) } }, MEMBERSHIP_FIELDS)).map((one) => [one._id, one])) : new Map()
    for (const slate of own) {
      if (others.some((row) => row.slateId === slate._id && people.has(row.userId) && standingGrants(slate, [row], people.get(row.userId)).length)) out.set(slate._id, 'shared')
    }

    // its project's link, people and team
    const driveTeam = new Map() // slate id → the team its project is in, which may be another than the slate's own
    const placed = own.filter((slate) => slate.projectId)
    if (placed.length) {
      const folders = await rowsOf(projects, { _id: { $in: idsOf(placed.map((s) => s.projectId)) } }, { rootId: 1 })
      const rootOf = new Map(folders.map((row) => [row._id, row.rootId || row._id]))
      const roots = idsOf([...rootOf.values()])
      const [drives, grants] = roots.length ? await Promise.all([
        rowsOf(projects, { _id: { $in: roots } }, { _id: 1, ownerId: 1, orgId: 1, rootId: 1, parentId: 1, roster: 1 }),
        rowsOf(projectAccess, { projectId: { $in: roots } }, { projectId: 1, kind: 1, userId: 1, orgId: 1, role: 1 }),
      ]) : [[], []]
      const teams = new Map()
      const hasOthers = (orgId) => {
        if (!teams.has(orgId)) teams.set(orgId, users.findOne(withMembers(orgId, { _id: { $ne: viewerId } }), { projection: { _id: 1 } }).then(Boolean))
        return teams.get(orgId)
      }
      for (const slate of placed) {
        const drive = drives.find((row) => row._id === rootOf.get(slate.projectId))
        if (!drive) continue
        if (drive.orgId) driveTeam.set(slate._id, drive.orgId)
        const rows = grants.filter((row) => row.projectId === drive._id && gives(row.role))
        /* eslint-disable no-await-in-loop */
        if (rows.some((row) => row.kind === 'link') || await publicView(slate, drive)) { out.set(slate._id, 'link'); continue }
        let open = (drive.ownerId && drive.ownerId !== viewerId) || rows.some((row) => row.kind === 'user' && row.userId && row.userId !== viewerId)
        for (const row of rows) if (!open && row.kind === 'team' && row.orgId) open = await hasOthers(row.orgId)
        if (open) out.set(slate._id, 'shared')
        /* eslint-enable no-await-in-loop */
      }
    }

    // the admins of its team, and of its project's (there not one who is only a class's person in that team: projects/project-access.mjs)
    const left = own.filter((slate) => out.get(slate._id) === null)
    for (const orgId of idsOf(left.flatMap((s) => [s.orgId, driveTeam.get(s._id)]))) {
      const admins = idsOf(await adminsOf(orgId)).filter((id) => id !== viewerId) // eslint-disable-line no-await-in-loop
      if (!admins.length) continue
      const accounts = await rowsOf(users, { _id: { $in: admins } }, MEMBERSHIP_FIELDS) // eslint-disable-line no-await-in-loop
      for (const admin of accounts.filter((one) => isMemberOf(one, orgId))) {
        const wanted = left.filter((slate) => out.get(slate._id) === null && (slate.orgId === orgId || (driveTeam.get(slate._id) === orgId && seesTeamWide(admin, orgId))))
        if (!wanted.length) continue
        for (const id of await adminReach(admin._id, wanted)) out.set(id, 'admins') // eslint-disable-line no-await-in-loop
      }
    }
    return out
  }
}
