/* eslint-disable no-underscore-dangle */
// Loads the project input to the slate rule, once per question. Meteor-free, with injected stores
// (raw MongoDB driver collections, or anything with findOne and find().toArray()):
//   projects       the 'projects' collection (drives and folders)
//   projectAccess  the 'projectAccess' collection (a drive's grants)
//   users          Meteor.users (orgId)
//   isTeamAdmin(userId, orgId) -> boolean   the team admin claim, while they are in that team (AuthManager)
//   publicView(board, drive) -> object|null   whether a slate opens read-only for anyone with its link
//                     (Living architecture of a public repository: recipes-hooks.mjs); optional
//   apartFrom(userId) -> Set|null    the people this person is kept apart from (server/blocks): no role in a project of
//     theirs, nor through any project on a slate of theirs
//   heldDrives(userId) -> Set|null   the school class projects this person still holds though their roster no longer
//                     lists them: no role in any of them (server/roster/departed.mjs); optional
//   slateReach(userId, slate) -> 'all' | 'grants' | 'none'   how far this person's project right reaches on someone else's
//                                          slate (roster/staff-reach.mjs)
//   driveRight(userId, drive) -> boolean   whether a drive owner's or team admin's right on this drive counts for this
//                     person: on a school class's project only for its present real teacher (server/roster/staff-reach.mjs);
//                     optional
//   arrivals          who came by a project's link (arrivals.mjs); optional
//   slates            the 'slates' collection, for what a list of a project's slates leaves out (shutSlates); optional. With it:
//   slateReaches(userId, slates) -> Map   slateReach for many slates at once, by their ids
//   openAlone(userId, slates) -> Set      the ids of those whose own sharing opens them for this person
//
// The answer feeds resolveSlateRole's projectRole (methods/slate-role.mjs) at every door.
import { PROJECT_ROLE_RANK, resolveProjectRole } from './project-role.mjs'
import { membershipRoleIn } from '../../imports/api/common/classroom.mjs'

const isId = (value) => typeof value === 'string' && value.length > 0 && value.length <= 128
// what a role is worked out from (project-prints.mjs compares the same)
export const GRANT_FIELDS = { projectId: 1, kind: 1, userId: 1, orgId: 1, role: 1, accessKey: 1 }
// (what the project rule reads of a drive: a page that follows a drive's sharing watches these, creative-slates.js)
export const DRIVE_FIELDS = { _id: 1, ownerId: 1, orgId: 1, rootId: 1, parentId: 1, recipesPaused: 1, sharingRevision: 1, lastTerm: 1, roster: 1 }
// Last term's class (Slatebox Classes rollover, server/roster/service.mjs sweep) is a read-only archive: whatever
// role a person had in it, its owner the teacher included, they may open it and nothing more.
const ARCHIVE_ROLE = 'viewer'
// (what a slate's own sharing is read from: methods/slate-role.mjs)
const OWN_SHARING_FIELDS = { _id: 1, userId: 1, orgId: 1, 'options.isPublic': 1, 'options.isUnlisted': 1, 'options.isPrivate': 1 }
/** Whether the drive is a read-only archive (last term's class). */
export const isArchiveDrive = (drive) => drive?.lastTerm === true

//   ownTeam           which team the running call keeps to (teams/own-team.mjs): acting(user), otherDrive(userId, drive); optional
export function createProjectAccess({ projects, projectAccess, users, ownTeam = null, isTeamAdmin = async () => false, publicView = async () => null, heldDrives = async () => null, apartFrom = async () => null, driveRight = async () => true, slateReach = async () => 'all', arrivals = null, slates = null, slateReaches = async () => new Map(), openAlone = async () => new Set(), shutToLinks = async () => false }) {
  async function driveOf(projectId) {
    if (!isId(projectId)) return null
    const found = await projects.findOne({ _id: projectId }, { projection: DRIVE_FIELDS })
    if (!found) return null
    if (found.rootId === found._id) return found
    return projects.findOne({ _id: found.rootId }, { projection: DRIVE_FIELDS })
  }

  /** driveOf for several projects, in one read (two with folders among them): a Map, null for one that is not there. */
  async function drivesOf(projectIds) {
    const read = async (ids) => new Map((ids.length ? await projects.find({ _id: { $in: ids } }, { projection: DRIVE_FIELDS }).toArray() : []).map((row) => [row._id, row]))
    const found = await read([...new Set(projectIds.filter(isId))])
    const roots = await read([...new Set([...found.values()].map((row) => row.rootId))].filter((id) => id && !found.has(id)))
    return new Map(projectIds.map((id) => [id, found.has(id) ? found.get(found.get(id).rootId) ?? roots.get(found.get(id).rootId) ?? null : null]))
  }

  async function memberOf(user) {
    if (!user?._id) return { orgIds: [], orgId: null, narrow: false }
    // The caller may hand in a partial user ({ _id } from a token): read the team from the account.
    const own = ownTeam?.runningTeam(user._id)
    const read = own === undefined && user.orgId !== undefined && user.teams !== undefined ? user : (await users.findOne({ _id: user._id }, { projection: { orgId: 1, isOrgOwner: 1, teams: 1 } })) || {}
    const account = own === undefined ? read : ownTeam.acting({ ...read, _id: user._id }) ?? {}
    const orgId = own === undefined && user.orgId !== undefined ? user.orgId : account.orgId
    // A student or co-teacher in a teacher's team (Slatebox Classes) is not reached by the team's
    // team-wide grants and is never its admin: only their own class grants open projects.
    const narrow = Boolean(orgId && membershipRoleIn(account, orgId))
    return { orgIds: orgId && !narrow ? [orgId] : [], orgId: orgId || null, narrow }
  }

  /**
   * @param {object|null} user   { _id, orgId? } or null for a guest
   * @param {string} projectId   a drive or a folder
   * @param {object} [options]
   * @param {string|null} [options.linkKey]   a drive link key (/p/<key>, ?p=<key>)
   * @param {boolean} [options.token]          an API token or connected app: user and team grants
   *   only; no link grant and no team admin's manager rights (as a token never uses an unlisted
   *   link and never acts as an admin on slates)
   */
  // grantsOnly: only what the project's own grants give this person (roster/staff-reach.mjs slateReach 'grants')
  // reads: what was read already, for all the projects of one question (rolesFor)
  async function roleIn(drive, user, { linkKey = null, token = false, grantsOnly = false, reads = null } = {}) {
    if (!drive) return null
    // off a school's roster, its class is not theirs any more: not as owner, admin or by a grant (departed.mjs)
    if (user?._id && (reads ? reads.held : await heldDrives(user._id))?.has(drive._id)) return null
    // a token's call: another team's project is not there for it
    if (user?._id && await ownTeam?.otherDrive(user._id, drive)) return null
    if (user?._id && drive.ownerId && (reads ? reads.apart : await apartFrom(user._id))?.has(drive.ownerId)) return null
    const { orgIds, orgId, narrow } = reads?.member ?? await memberOf(user)
    const grants = reads ? reads.grants.get(drive._id) ?? [] : await projectAccess.find({ projectId: drive._id }, { projection: GRANT_FIELDS }).toArray()
    let teamAdmin = !token && !narrow && Boolean(user?._id && drive.orgId && orgId === drive.orgId && await (reads?.isTeamAdmin ?? isTeamAdmin)(user._id, orgId))
    // a school class's project: its owner's and a team admin's rights count only for its present real teacher; a school
    // student's own: a team admin's only for present staff on their roster (roster/staff-reach.mjs)
    let rule = drive
    if (grantsOnly) {
      teamAdmin = false
      rule = { ...drive, ownerId: null }
    } else if (user?._id && (teamAdmin || (drive.roster?.classId && drive.ownerId === user._id)) && !(await driveRight(user._id, drive))) {
      teamAdmin = false
      if (drive.roster?.classId) rule = { ...drive, ownerId: null }
    }
    const role = resolveProjectRole(rule, user?._id ? user : null, grants, { linkKey: token ? null : linkKey, memberOrgIds: orgIds, teamAdmin })
    return role && isArchiveDrive(drive) ? ARCHIVE_ROLE : role
  }

  // The key a person in a page is there by: the address's when it is the project's link, else the link they came by before.
  // So an old or wrong key never hides a good row, and an old row never hides a good key. Worked out once for a question,
  // ahead of every roleIn of it: with a key in one of them only, a row and a key would give different answers.
  async function keyFor(drive, user, linkKey) {
    if (!arrivals || !drive || !user?._id) return linkKey
    const link = async () => (await projectAccess.findOne({ projectId: drive._id, kind: 'link' }, { projection: { accessKey: 1 } }))?.accessKey ?? null
    if (linkKey && linkKey === await link()) return linkKey
    return (await arrivals.keyOf(user._id, drive._id, link)) ?? linkKey
  }

  /**
   * A person opened a page of the project (a drive or a folder of it) with a link's key in the address: remembered while that
   * link stands (arrivals.mjs), when the key is the project's link's and gives more than they have there without it. Nothing is
   * answered: a page opens, or not, by its own rule. A row that could not be written never keeps a page from opening.
   */
  async function arrive(user, projectId, linkKey) {
    if (!arrivals || !user?._id || typeof linkKey !== 'string' || !linkKey) return
    try {
      const drive = await driveOf(projectId)
      const link = drive && await projectAccess.findOne({ projectId: drive._id, kind: 'link', accessKey: linkKey }, { projection: { _id: 1 } })
      if (!link) return
      const [own, byLink] = [await roleIn(drive, user), await roleIn(drive, user, { linkKey })]
      if ((PROJECT_ROLE_RANK[byLink] || 0) > (PROJECT_ROLE_RANK[own] || 0)) await arrivals.arrived(user._id, drive._id, linkKey)
    } catch (error) {
      console.error('[projects] a visit by a link was not remembered:', error?.name || 'error')
    }
  }

  // The project and, nested, every folder under it: the projects a list of its slates covers.
  async function folderIds(projectId, { nested = true } = {}) {
    if (!isId(projectId)) return []
    const project = await projects.findOne({ _id: projectId }, { projection: { _id: 1, rootId: 1 } })
    if (!project) return []
    if (!nested) return [project._id]
    const tree = await projects.find({ rootId: project.rootId }, { projection: { _id: 1, parentId: 1 } }).toArray()
    const out = [project._id]
    for (let i = 0; i < out.length; i += 1) for (const row of tree) if (row.parentId === out[i]) out.push(row._id)
    return out
  }

  // The role the slate's drive gives this person (null when the slate is in no drive).
  // publicView: false leaves out a slate its recipe opens to anyone with the link (the doors of a slate's
  // team-only parts: chat, comments, transcripts, calls, voice), so those stay with the people it is shared with.
  // inPage: the person asks from a page (or a page's open feed does, for them), so the link they came by counts. A door
  // that does not say so gets their own right only: a token, a connected app and work without the person never ride on it.
  async function slateProjectRole(board, user, { linkKey: given = null, token = false, inPage = false, publicView: viaLink = true } = {}) {
    if (!board?.projectId) return null
    if (user?._id && board.userId && (await apartFrom(user._id))?.has(board.userId)) return null
    const drive = await driveOf(board.projectId)
    let linkKey = inPage && !token ? await keyFor(drive, user, given) : given
    // (a slate that goes with an ended class opens by no project's link: sharing/ended-class.mjs)
    if (linkKey && !token && (await shutToLinks(board))) linkKey = null
    let role = await roleIn(drive, user, { linkKey, token })
    // someone else's slate: a school student's opens through the project only as far as the roster rule lets this person
    // (roster/staff-reach.mjs slateReach): owning or running the project or team gives nothing by itself there
    if (role && user?._id && board.userId && board.userId !== user._id) {
      const reach = await slateReach(user._id, board)
      if (reach !== 'all') role = await reachingRole(drive, user, reach, { linkKey, token })
    }
    // Someone with no account opens through a drive link as a viewer at most: editing and
    // commenting need an account (a guest's save is refused on any private slate).
    if (!user?._id && role) return 'viewer'
    if (role) return role
    // Nobody shared the drive with this person: a slate its recipe opens to anyone with the link
    // (Living architecture of a public repository) opens read-only. Never for an API token: an
    // agent reads what its person was given.
    if (drive && !token && viaLink && (await publicView(board, drive))) return 'viewer'
    return null
  }

  // The role a right that reaches this far gives on someone else's slate in the drive (roster/staff-reach.mjs: 'all', 'grants'
  // or 'none'): for the slate that is opened (slateProjectRole) and for a list of them (shutSlates).
  async function reachingRole(drive, user, reach, options) {
    if (reach === 'none') return null
    return roleIn(drive, user, reach === 'grants' ? { ...options, grantsOnly: true } : options)
  }

  // The school students (but this one) who have a slate here.
  async function studentsWithin(inside, except = null) {
    const owners = (await slates.distinct('userId', inside)).filter((id) => id && id !== except)
    if (!owners.length) return []
    return (await users.find({ _id: { $in: owners }, 'classroom.student': true }, { projection: { _id: 1 } }).toArray()).map((one) => one._id)
  }

  /**
   * Of the slates in these projects, the ids of those a list that is read by others than the person it was made for names to
   * nobody: every school student's that is not public.
   */
  async function unlistedForAll(projectIds) {
    const inside = { projectId: { $in: projectIds } }
    const students = slates && projectIds?.length ? await studentsWithin(inside) : []
    if (!students.length) return []
    return (await slates.find({ ...inside, userId: { $in: students }, 'options.isPublic': { $ne: true } }, { projection: { _id: 1 } }).toArray()).map((row) => row._id)
  }

  /**
   * Of the slates in these projects (all in one drive, which this person has a role in), the ids of those they may not open: no
   * list, count, search or agent gives them one (docs: roster/staff-reach.mjs). Only a school student's slate can be such a one,
   * so a project with none costs two reads, and one with thousands a few more, however many they are. What opens only by its
   * link (unlisted, or its recipe's) stays shut here: a list never hands out an address. linkKey, token, inPage: as
   * slateProjectRole's.
   */
  async function shutSlates(user, projectIds, { linkKey: given = null, token = false, inPage = false } = {}) {
    if (!slates || !user?._id || !projectIds?.length) return []
    const inside = { projectId: { $in: projectIds } }
    const students = await studentsWithin(inside, user._id)
    if (!students.length) return []
    const drive = await driveOf(projectIds[0])
    const linkKey = inPage && !token ? await keyFor(drive, user, given) : given
    const reaches = await slateReaches(user._id, students.map((id) => ({ _id: id, userId: id, projectId: projectIds[0] })))
    const reachOf = (id) => reaches.get(id) ?? 'none'
    const roles = new Map()
    for (const reach of new Set(students.map(reachOf))) roles.set(reach, await reachingRole(drive, user, reach, { linkKey, token })) // eslint-disable-line no-await-in-loop
    const shut = students.filter((id) => !roles.get(reachOf(id)))
    if (!shut.length) return []
    const rows = await slates.find({ ...inside, userId: { $in: shut } }, { projection: OWN_SHARING_FIELDS }).toArray()
    const open = await openAlone(user._id, rows)
    return rows.filter((row) => !open.has(row._id)).map((row) => row._id)
  }

  return {
    /** The team this person's running call keeps to (undefined: whichever they have open). */
    runningTeam: (userId) => ownTeam?.runningTeam(userId),
    driveOf,
    folderIds,
    shutSlates,
    unlistedForAll,
    arrive,
    async roleFor(user, projectId, options = {}) {
      return roleIn(await driveOf(projectId), user, options)
    },
    drivesOf,
    /**
     * Whether this drive is a school class's that came to this person without the class: they own it and do not teach it (its
     * teacher left the team), so owning it opens nothing (driveRight). All they may do is turn its link off (core.mjs share).
     */
    async ownsWithoutClass(user, drive) {
      if (!user?._id || !drive?.roster?.classId || drive.ownerId !== user._id || (await heldDrives(user._id))?.has(drive._id)) return false
      return !(await driveRight(user._id, drive))
    },
    /**
     * roleFor in several projects at once: a Map of each to its role, or null. The same answers for one read a collection,
     * however many projects there are; only a right a class decides is still asked project by project (driveRight).
     */
    async rolesFor(user, projectIds, options = {}) {
      const drives = await drivesOf(projectIds)
      const ids = [...new Set([...drives.values()].filter(Boolean).map((drive) => drive._id))]
      if (!ids.length) return new Map(projectIds.map((id) => [id, null]))
      const [held, apart, member, rows] = await Promise.all([
        user?._id ? heldDrives(user._id) : null,
        user?._id ? apartFrom(user._id) : null,
        memberOf(user),
        projectAccess.find({ projectId: { $in: ids } }, { projection: GRANT_FIELDS }).toArray(),
      ])
      const grants = new Map(ids.map((id) => [id, []]))
      for (const row of rows) grants.get(row.projectId)?.push(row)
      let admin = null
      const reads = { held, apart, member, grants, isTeamAdmin: (userId, orgId) => { admin ??= isTeamAdmin(userId, orgId); return admin } }
      return new Map(await Promise.all(projectIds.map(async (id) => [id, await roleIn(drives.get(id), user, { ...options, reads })])))
    },
    // The projects a list of this project's slates covers for this person (the slates.open project
    // page), or [] when they have no role in it. A drive link's key (/p/<key>) gives its holder the
    // link's role, and so the drive's slates: a project role opens every slate in the drive on top
    // of the slate's own sharing (methods/slate-role.mjs resolveSlateRole).
    async listableProjectIds(user, projectId, { linkKey = null, token = false, nested = false } = {}) {
      if (!user?._id || !isId(projectId)) return []
      const role = await roleIn(await driveOf(projectId), user, { linkKey: typeof linkKey === 'string' && linkKey ? linkKey : null, token })
      if (!role) return []
      return folderIds(projectId, { nested })
    },
    slateProjectRole,
    // The role a drive link gives by itself, from the stored link, when its key is given for a slate of that drive, or the
    // person in a page (inPage) came by it before; else null. The person's own role never counts here: a slate's comments,
    // calls and voice ask it (common/slate-access.js canReadComments).
    async slateLinkRole(board, user, { linkKey: given = null, inPage = false } = {}) {
      if (!board?.projectId) return null
      const drive = await driveOf(board.projectId)
      const linkKey = inPage ? await keyFor(drive, user, given) : given
      if (typeof linkKey !== 'string' || !linkKey || (await shutToLinks(board))) return null
      const link = drive && await projectAccess.findOne({ projectId: drive._id, kind: 'link', accessKey: linkKey }, { projection: { role: 1 } })
      return link ? resolveProjectRole({ _id: drive._id }, null, [{ projectId: drive._id, kind: 'link', accessKey: linkKey, role: link.role }], { linkKey }) : null
    },
    // Whether the slate sits in a read-only archive (last term's class): nobody changes it, its owner included.
    async slateInArchive(board) {
      if (!board?.projectId) return false
      return isArchiveDrive(await driveOf(board.projectId))
    },
    // Whether the slate opens for anyone with its link this way (the viewer bar, the page's robots
    // meta): the recipe's answer, or null.
    async slatePublicView(board) {
      if (!board?._id || !board.projectId) return null
      const drive = await driveOf(board.projectId)
      return drive ? publicView(board, drive) : null
    },
    // The drives this person sees in their sidebar: their own, those shared with them by name or
    // through their team, and, for a team admin, every drive of the team.
    async readableDriveIds(user) {
      if (!user?._id) return []
      const { orgId: current, narrow } = await memberOf(user)
      const orgId = narrow ? null : current
      const ids = new Set()
      const mine = async (drive) => !drive.roster?.classId || (await driveRight(user._id, drive))
      for (const drive of await projects.find({ ownerId: user._id, parentId: null }, { projection: { _id: 1, roster: 1, ownerId: 1 } }).toArray()) if (await mine(drive)) ids.add(drive._id)
      const grants = await projectAccess.find({
        $or: [{ kind: 'user', userId: user._id }, ...(orgId ? [{ kind: 'team', orgId }] : [])],
        role: { $ne: 'none' },
      }, { projection: { projectId: 1 } }).toArray()
      for (const grant of grants) ids.add(grant.projectId)
      if (orgId && await isTeamAdmin(user._id, orgId)) {
        // outside a class it is the owner that decides (driveRight): once for each, however many projects they have
        const byOwner = new Map()
        const reaches = (drive) => {
          if (drive.roster?.classId) return driveRight(user._id, drive)
          if (!byOwner.has(drive.ownerId)) byOwner.set(drive.ownerId, driveRight(user._id, drive))
          return byOwner.get(drive.ownerId)
        }
        for (const drive of await projects.find({ orgId, parentId: null }, { projection: { _id: 1, roster: 1, ownerId: 1 } }).toArray()) if (drive.ownerId === user._id ? await mine(drive) : await reaches(drive)) ids.add(drive._id)
      }
      const held = await heldDrives(user._id)
      const away = ids.size ? await ownTeam?.leftOut(user._id) : null
      if (away) for (const id of away.projectIds) ids.delete(id)
      const apart = await apartFrom(user._id)
      if (apart && ids.size) for (const drive of await projects.find({ _id: { $in: [...ids] }, ownerId: { $in: [...apart] } }, { projection: { _id: 1 } }).toArray()) ids.delete(drive._id)
      return held?.size ? [...ids].filter((id) => !held.has(id)) : [...ids]
    },
  }
}
