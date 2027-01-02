// What enterprise code sees of projects (the loader hands it in as context.projects). Server-side,
// by account id: every call runs as that account would through a token (its own and its team's
// grants; never a drive link, never a team admin's manager rights), so a recipe can do in a project
// only what its owner's token could.
//
//   get(projectId) -> Project | null
//   roleFor(userId, projectId) -> 'owner'|'manager'|'editor'|'commenter'|'viewer'|null
//   roleInItsTeam(userId, projectId) -> the same, whichever of their teams they have open
//   inItsTeam -> this same interface for work that goes on by itself (a recipe's runs): the person is asked for in the
//     project's own team while they are in it, so opening another team takes nothing from it
//   listSlates(projectId, { folders = true, userId, forAll }) -> [{ _id, shareId, name, userId, lastSaved, projectId }]
//     userId: for a person who picks or reads them: only those they may open
//     forAll: for a list others read too: none of a school student's that is not public
//   ensureFolder(userId, parentId, name) -> Project      idempotent by (parentId, name); needs editor
//   ensureManagedFolder(userId, parentId, { key, name, instanceId, known }) -> Project
//                                                         a recipe's folder, found by its key (even renamed)
//   folders(projectId) -> [{ _id, parentId, name, depth, managedBy }]   every folder of the drive
//   removeEmptyFolder(userId, folderId) -> boolean         deletes it only while it is empty (a manager may)
//   createSlate(userId, projectId, { name, source }) -> { slateId, shareId, revision }
//   moveSlate(userId, shareId, projectId) -> void
//   removeSlate(userId, shareId) -> boolean             a slate the account owns, to the trash (Delete)
//   openToTeam(projectId) -> boolean                      the whole team was let in (a grant to its team, folders as the drive)
//   isRecipesPaused(projectId) -> boolean                 the drive's switch (folders read the drive)
//   setRecipesPaused(userId, projectId, paused) -> void   manager or above
//   onDeleted(fn(projectId)) -> void                      a drive was deleted
//   onAccessLost(fn({ projectId, userId, orgId })) -> void someone lost their role in a drive
//   createStarter(principal, name, kind) -> projectId      a starter drive (core.mjs): hidden until settled
//   settleStarter(projectId) -> boolean                    the starter is the person's now
//   discardStarter(principal, projectId) -> boolean        deleted now, only while untouched
//   driveNames(userId) -> [name]                          the names of the drives the account owns
//   onHolds(fn(driveId, projectIds) -> boolean) -> void    something keeps a starter drive (never swept)
import { askedTogether } from '../common/asked-together.mjs'
import { isOnlyKnown } from '../common/known-answer.mjs'
import { standingIn } from '../teams/memberships.mjs'

const asAgent = (userId, more) => ({ kind: 'agent', userId, tokenId: null, scopes: ['projects:read', 'projects:write'], ...more })

// core: the projects core (core.mjs), or a function returning it (bound once the Meteor side has
// made it, so enterprise code registered before then holds the same api). hooks: where onDeleted
// adds to (the core's own by default; host.mjs shares one list with a core made later).
export function createProjectsApi(core, { hooks = null } = {}) {
  const live = typeof core === 'function' ? core : () => core
  // A list of projects asks for each: what one person is asked for in one turn is read together, and so are folders.
  // (Someone who may not take a failed read for a no is asked for by themselves: common/known-answer.mjs.)
  const roleTogether = askedTogether(async (projectIds, group) => {
    const c = live()
    const [userId] = JSON.parse(group)
    const user = await c.stores.users.findOne({ _id: userId }, { projection: { _id: 1, orgId: 1, teams: 1 } })
    return user ? c.access.rolesFor({ ...user, orgId: user.orgId ?? null, teams: user.teams ?? null }, projectIds, { token: true }) : new Map()
  })
  const foldersTogether = askedTogether(async (projectIds) => {
    const c = live()
    const drives = await c.access.drivesOf(projectIds)
    const ids = [...new Set([...drives.values()].filter(Boolean).map((drive) => drive._id))]
    const inside = new Map(ids.map((id) => [id, []]))
    if (ids.length) for (const row of await c.driveTree(ids)) if (row._id !== row.rootId) inside.get(row.rootId)?.push(row)
    return new Map(projectIds.map((id) => [id, inside.get(drives.get(id)?._id) ?? []]))
  })
  // the drive's team, for work done in it (inItsTeam)
  const teamOf = async (projectId) => {
    const drive = typeof projectId === 'string' ? await live().access.driveOf(projectId) : null
    return drive?.orgId ?? null
  }
  const teamOfSlate = async (shareId) => {
    const slate = typeof shareId === 'string' ? await live().stores.slates.findOne({ shareId }, { projection: { projectId: 1 } }) : null
    return teamOf(slate?.projectId)
  }
  const roleInItsTeam = async (userId, projectId) => {
    const c = live()
    const user = typeof userId === 'string' && userId ? await c.stores.users.findOne({ _id: userId }, { projection: { _id: 1, orgId: 1, teams: 1 } }) : null
    if (!user) return null
    const orgId = (await c.access.drivesOf([projectId])).get(projectId)?.orgId
    const there = standingIn(user, orgId)
    return (await c.access.rolesFor({ ...there, orgId: there.orgId ?? null, teams: user.teams ?? null }, [projectId], { token: true })).get(projectId) ?? null
  }
  const interfaceFor = (itsTeam) => {
    const agentIn = async (userId, projectId) => asAgent(userId, itsTeam && { inTeam: await teamOf(projectId) })
    const agentAt = async (userId, shareId) => asAgent(userId, itsTeam && { inTeam: await teamOfSlate(shareId) })
    return {
    async get(projectId) {
      const { stores } = live()
      return typeof projectId === 'string' ? stores.projects.findOne({ _id: projectId }) : null
    },
    async roleFor(userId, projectId) {
      if (itsTeam) return roleInItsTeam(userId, projectId)
      if (typeof userId !== 'string' || !userId) return null
      // (a token's call and the page of the same person are two askers: teams/own-team.mjs runningTeam)
      const team = live().access.runningTeam?.(userId)
      return roleTogether(JSON.stringify([userId, isOnlyKnown(), team === undefined ? 'open' : { team }]), projectId)
    },
    /** As roleFor, whichever of their teams they have open: for something that must be over for good, not until they switch back. */
    roleInItsTeam,
    async listSlates(projectId, { folders = true, userId = null, forAll = false } = {}) {
      const c = live()
      const { stores } = c
      const ids = await c.folderIds(projectId, { nested: folders })
      if (!ids.length) return []
      const found = userId ? await stores.users.findOne({ _id: userId }, { projection: { _id: 1, orgId: 1, teams: 1 } }) : null
      if (userId && !found) return []
      const user = itsTeam && found ? standingIn(found, await teamOf(projectId)) : found
      const rows = await stores.slates.find(user ? await c.listed({ user: { ...user, orgId: user.orgId ?? null }, token: true }, ids) : { projectId: { $in: ids } }, {
        projection: { _id: 1, shareId: 1, userId: 1, lastSaved: 1, projectId: 1, 'options.name': 1 },
        sort: { lastSaved: -1 },
      }).toArray()
      const out = new Set(forAll ? await c.access.unlistedForAll(ids) : [])
      return rows.filter((row) => !out.has(row._id)).map((row) => ({ _id: row._id, shareId: row.shareId, name: row.options?.name || '', userId: row.userId, lastSaved: row.lastSaved, projectId: row.projectId }))
    },
    ensureFolder: async (userId, parentId, name) => live().ensureFolder(await agentIn(userId, parentId), parentId, name),
    ensureManagedFolder: async (userId, parentId, options = {}) => live().ensureManagedFolder(await agentIn(userId, parentId), parentId, options),
    async folders(projectId) {
      return (await foldersTogether('', projectId)) ?? []
    },
    async removeEmptyFolder(userId, folderId) {
      const c = live()
      const { stores } = c
      const folder = typeof folderId === 'string' ? await stores.projects.findOne({ _id: folderId }) : null
      if (!folder || !folder.parentId) return false
      if (await stores.slates.countDocuments({ projectId: folderId }) || await stores.projects.countDocuments({ parentId: folderId })) return false
      try {
        await c.remove(await agentIn(userId, folderId), folderId)
        return true
      } catch {
        return false
      }
    },
    createSlate: async (userId, projectId, options = {}) => live().createSlate(await agentIn(userId, projectId), projectId, options),
    async moveSlate(userId, shareId, projectId) {
      await live().moveSlate(projectId ? await agentIn(userId, projectId) : await agentAt(userId, shareId), shareId, projectId)
    },
    async removeSlate(userId, shareId) {
      try {
        return (await live().deleteOwnSlate(await agentAt(userId, shareId), shareId)).deleted
      } catch {
        return false
      }
    },
    async openToTeam(projectId) {
      const c = live()
      const drive = typeof projectId === 'string' ? await c.access.driveOf(projectId) : null
      return Boolean(drive?.orgId && await c.stores.projectAccess.findOne({ projectId: drive._id, kind: 'team', orgId: drive.orgId }, { projection: { _id: 1 } }))
    },
    async isRecipesPaused(projectId) {
      const drive = await live().access.driveOf(projectId)
      return Boolean(drive?.recipesPaused)
    },
    async setRecipesPaused(userId, projectId, paused) {
      await live().setRecipesPaused(await agentIn(userId, projectId), projectId, paused)
    },
    onDeleted(fn) {
      if (typeof fn !== 'function') throw new Error('projects.onDeleted takes a function')
      const list = hooks || live().hooks
      list.deleted.push(fn)
    },
    // Beyond the frozen interface: starter drives (core.mjs), made by code on the person's way somewhere.
    async createStarter(principal, name, kind) {
      return (await live().create(principal, { name: String(name || '').slice(0, 80) }, { starter: { kind } })).projectId
    },
    settleStarter: (projectId) => live().settleStarter(projectId),
    async discardStarter(principal, projectId) {
      return (await live().discardStarter(principal, projectId)).deleted
    },
    async driveNames(userId) {
      const { stores } = live()
      if (typeof userId !== 'string' || !userId) return []
      return (await stores.projects.find({ ownerId: userId, parentId: null }, { projection: { name: 1 } }).toArray()).map((row) => row.name)
    },
    onHolds(fn) {
      if (typeof fn !== 'function') throw new Error('projects.onHolds takes a function')
      const list = hooks || live().hooks
      if (!list.holds) list.holds = []
      list.holds.push(fn)
    },
    // Beyond the frozen interface: someone lost their role in a drive (unshared, lowered below
    // editor, removed from the team, account deleted): fn({ projectId, userId, orgId }).
    onAccessLost(fn) {
      if (typeof fn !== 'function') throw new Error('projects.onAccessLost takes a function')
      const list = hooks || live().hooks
      list.accessLost.push(fn)
    },
    }
  }
  return Object.freeze({ ...interfaceFor(false), inItsTeam: Object.freeze(interfaceFor(true)) })
}
