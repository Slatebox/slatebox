// The project access loader on the real collections: the one every door of the slate rule asks
// (common/slate-access.js, methods/slates.js, methods/creative-slates.js, api-token-auth.mjs,
// methods/users.js). It imports only the collections and the claim check, so any of them can
// import it without pulling in the projects core.
import { Meteor } from 'meteor/meteor'
import AuthManager from '../../imports/api/common/AuthManager'
import CONSTANTS from '../../imports/api/common/constants'
import { ProjectAccess, ProjectArrivals, Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { createArrivals } from './arrivals.mjs'
import { createProjectAccess } from './project-access.mjs'
import { projectRoleToSlateRole } from './project-role.mjs'
import { goesWithEndedClass } from '../sharing/ended-class-meteor'
import { recipeHooks } from '../recipes-hooks.mjs'
import { departedHolds } from '../roster/departed-meteor'
import { staffReach } from '../roster/staff-reach-meteor'
import { ownName, ownNameQuery, resolveSlateRole, slateVisibility } from '../methods/slate-role.mjs'
import { openGuardedRows } from '../link-protection/guard.mjs'
import { PERSON_FIELDS } from '../sharing/named-access.mjs'
import { apartFrom } from '../blocks/meteor'
import { ownTeam } from '../teams/own-team-meteor.js'

export const projectArrivals = createArrivals({ arrivals: ProjectArrivals.rawCollection() })

// Of these slates, the ids of those their own sharing opens for this person, their project and team left out: a public one, or
// one they are named on. (A course's mark only lowers a role, methods/slate-role.mjs courseSlateCap: it is not read here.)
async function openAlone(userId, slates) {
  const user = await Meteor.users.rawCollection().findOne({ _id: userId }, { projection: PERSON_FIELDS })
  if (!user || !slates.length) return new Set()
  const rows = await SlateAccess.rawCollection().find({ slateId: { $in: slates.map((slate) => slate._id) }, $or: [{ userId }, { type: 'public' }] }).toArray()
  const bySlate = Map.groupBy(await openGuardedRows(rows, { user }), (row) => row.slateId)
  return new Set(slates.filter((slate) => {
    const all = bySlate.get(slate._id) ?? [], type = slateVisibility(slate), own = ownNameQuery(slate, user)
    return resolveSlateRole(slate, user, false, [...all.filter((row) => row.type === type), ...ownName(own, all)])
  }).map((slate) => slate._id))
}

export const projectAccess = createProjectAccess({
  ownTeam,
  arrivals: projectArrivals,
  projects: Projects.rawCollection(),
  projectAccess: ProjectAccess.rawCollection(),
  users: Meteor.users.rawCollection(),
  isTeamAdmin: (userId, orgId) => AuthManager.userHasClaim(userId, [CONSTANTS.claims.admin._id], undefined, { inTeam: orgId }),
  // a Living architecture slate of a public repository opens read-only for anyone with its link
  publicView: async (board, drive) => (drive?.roster?.classId && (await goesWithEndedClass(board._id)) ? null : recipeHooks.publicView(board, drive)),
  // a slate that goes with a class its teacher ended opens to nobody by a link (sharing/ended-class.mjs)
  shutToLinks: (board) => goesWithEndedClass(board._id),
  // a school class someone off its roster still holds: no role in it (roster/departed.mjs)
  heldDrives: (userId) => departedHolds.heldDrives(userId),
  apartFrom,
  // a school class's project: its owner's and a team admin's rights only for its present real teacher (roster/staff-reach.mjs)
  driveRight: (userId, drive) => staffReach.driveRight(userId, drive),
  slateReach: (userId, slate) => staffReach.slateReach(userId, slate),
  slates: Slates.rawCollection(),
  slateReaches: (userId, slates) => staffReach.slateReaches(userId, slates),
  openAlone,
})

// The slate rule's projectRole input (methods/slate-role.mjs resolveSlateRole).
//   projectKey: a drive link's key the address carried (?p=<key>); token: an API token's account;
//   inPage: asked by a person in a page, so the link they came by before counts too (arrivals.mjs)
export const slateProjectRoleOf = (board, user, { projectKey = null, token = false, inPage = false, publicView = true } = {}) =>
  projectAccess.slateProjectRole(board, user, { linkKey: typeof projectKey === 'string' ? projectKey : null, token, inPage, publicView })

// The role a project's link gives by itself on this slate, as a slate's role (READ, COMMENT, EDIT), or null. user: { _id } or null.
export const slateLinkRoleOf = async (board, user, { projectKey = null, inPage = false } = {}) =>
  projectRoleToSlateRole(await projectAccess.slateLinkRole(board, user, { linkKey: typeof projectKey === 'string' ? projectKey : null, inPage }))

// Whether anyone besides the slate's owner may edit it through its team (a team admin) or its
// project (the project's people, its team's grants, its links): api-token-core.mjs othersCanEdit.
// Conservative: any project grant other than the owner's own counts.
export const slateOthersMayEdit = async (board) => {
  if (board?.orgId) return true
  if (!board?.projectId) return false
  const found = await Projects.rawCollection().findOne({ _id: board.projectId }, { projection: { _id: 1, rootId: 1, ownerId: 1, orgId: 1 } })
  if (!found) return false
  const drive = found.rootId && found.rootId !== found._id
    ? await Projects.rawCollection().findOne({ _id: found.rootId }, { projection: { _id: 1, ownerId: 1, orgId: 1 } })
    : found
  if (!drive) return false
  if (drive.orgId || (drive.ownerId && drive.ownerId !== board.userId)) return true
  const rows = await ProjectAccess.rawCollection().find({ projectId: drive._id }, { projection: { userId: 1 } }).toArray()
  return rows.some((row) => !(row.userId && row.userId === board.userId))
}

// Whether a slate sits in a read-only archive (last term's class): no door lets anyone edit it, its owner included
// (methods/native-slate-save.mjs canEditNativeSlate inArchive, common/slate-open-role.mjs, api-token-core.mjs).
export const slateInArchive = (board) => projectAccess.slateInArchive(board)
