// A stand-in for the Projects interface enterprise code receives as context.projects
// (web/app/server/projects/api.mjs, design A.6), for the recipes runtime's tests (MIT, test support).
// Same methods, same answers, in memory:
//   get(projectId)  roleFor(userId, projectId)  listSlates(projectId, { folders, userId })
//   ensureFolder(userId, parentId, name)  createSlate(userId, projectId, { name, source })
//   moveSlate(userId, shareId, projectId)  isRecipesPaused(projectId)  setRecipesPaused(userId, projectId, paused)
//   onDeleted(fn)  ensureManagedFolder(userId, parentId, { key, name, instanceId, known })  folders(projectId)
//   removeEmptyFolder(userId, folderId)  removeSlate(userId, shareId)
// Test helpers (not part of A.6): addDrive, share, unshare, deleteDrive, slates (the made slates), elsewhere (who has another team open).
const RANK = { none: 0, viewer: 1, commenter: 2, editor: 3, manager: 4, owner: 5 }

export function createFakeProjectsApi({ onSlateCreated = () => {} } = {}) {
  const projects = new Map()
  const roles = new Map() // `${userId}:${driveId}` → role
  const slates = new Map()
  const shut = new Set() // `${userId}:${shareId}`: a slate of the project this person may not open
  const deleted = []
  const trashed = new Map()
  const trash = []
  let n = 0
  const refuse = (status, code, message) => Object.assign(new Error(message), { status, code })
  const driveOf = (projectId) => {
    const p = projects.get(projectId)
    return p ? projects.get(p.rootId) : null
  }
  const elsewhere = new Set() // people who have another of their teams open
  async function roleInItsTeam(userId, projectId) {
    const drive = driveOf(projectId)
    if (!drive || !userId) return null
    if (drive.ownerId === userId) return 'owner'
    return roles.get(`${userId}:${drive._id}`) || null
  }
  const roleFor = async (userId, projectId) => (elsewhere.has(userId) ? null : roleInItsTeam(userId, projectId))
  const atLeast = async (userId, projectId, role) => RANK[(await roleFor(userId, projectId)) || 'none'] >= RANK[role]
  const api = Object.freeze({
    async get(projectId) {
      return projects.get(projectId) ? { ...projects.get(projectId) } : null
    },
    roleFor,
    roleInItsTeam,
    async listSlates(projectId, { folders = true, userId = null, forAll = false } = {}) {
      const ids = new Set([projectId])
      if (folders) for (const p of projects.values()) if (p.rootId === driveOf(projectId)?._id) ids.add(p._id)
      return [...slates.values()].filter((s) => ids.has(s.projectId) && !shut.has(`${userId}:${s.shareId}`) && !(forAll && [...shut].some((one) => one.endsWith(`:${s.shareId}`)))).map(({ _id, shareId, name, userId, lastSaved, slateVisibility, projectId: pid }) => ({ _id, shareId, name, userId, lastSaved, projectId: pid, ...(slateVisibility && { slateVisibility }) }))
    },
    async ensureFolder(userId, parentId, name) {
      if (!(await atLeast(userId, parentId, 'editor'))) throw refuse(403, 'forbidden', 'You cannot add folders here.')
      const parent = projects.get(parentId)
      const found = [...projects.values()].find((p) => p.parentId === parentId && p.name === name)
      if (found) return { ...found }
      if (parent.depth >= 6) throw refuse(400, 'too_deep', 'Folders nest at most 6 deep.')
      const folder = { _id: `f${++n}`, ownerId: parent.ownerId, orgId: parent.orgId, rootId: parent.rootId, parentId, depth: parent.depth + 1, name, description: '', color: null, recipesPaused: false }
      projects.set(folder._id, folder)
      return { ...folder }
    },
    // a recipe's folder by its key (even renamed), made once
    async ensureManagedFolder(userId, parentId, { key, name, instanceId = null, known = null } = {}) {
      const parent = projects.get(parentId)
      if (!parent) throw refuse(404, 'not_found', 'No such project.')
      const mine = (p) => p && p.rootId === parent.rootId && p.managedBy?.key === key
      const found = (known && mine(projects.get(known)) && projects.get(known)) || [...projects.values()].find(mine)
      if (found) {
        if (!(await roleFor(userId, found._id))) throw refuse(404, 'not_found', 'No such project.')
        return { ...found }
      }
      if (!(await atLeast(userId, parentId, 'editor'))) throw refuse(403, 'forbidden', 'You cannot add folders here.')
      if (parent.depth >= 6) throw refuse(400, 'too_deep', 'Folders nest at most 6 deep.')
      const folder = { _id: `f${++n}`, ownerId: parent.ownerId, orgId: parent.orgId, rootId: parent.rootId, parentId, depth: parent.depth + 1, name, description: '', color: null, recipesPaused: false, managedBy: { key, instanceId } }
      projects.set(folder._id, folder)
      return { ...folder }
    },
    async folders(projectId) {
      const drive = driveOf(projectId)
      return drive ? [...projects.values()].filter((p) => p.rootId === drive._id && p._id !== drive._id).map((p) => ({ ...p })) : []
    },
    async removeEmptyFolder(userId, folderId) {
      const folder = projects.get(folderId)
      if (!folder?.parentId || !(await atLeast(userId, folderId, 'manager'))) return false
      if ([...slates.values()].some((s) => s.projectId === folderId) || [...projects.values()].some((p) => p.parentId === folderId)) return false
      projects.delete(folderId)
      return true
    },
    async createSlate(userId, projectId, { name, source }) {
      if (!(await atLeast(userId, projectId, 'editor'))) throw refuse(403, 'forbidden', 'You cannot add slates here.')
      const slate = { _id: `s${++n}`, shareId: `share${n}`, name, userId, projectId, source, lastSaved: new Date(), revision: 0, nodes: [] }
      slates.set(slate._id, slate)
      await onSlateCreated(slate)
      return { slateId: slate._id, shareId: slate.shareId, revision: 0 }
    },
    async moveSlate(userId, shareId, projectId) {
      const slate = [...slates.values()].find((s) => s.shareId === shareId)
      if (!slate) throw refuse(404, 'not_found', 'No such slate.')
      slate.projectId = projectId
    },
    // a slate its owner deletes (to the trash): only its owner, while an editor of its project
    async removeSlate(userId, shareId) {
      const slate = [...slates.values()].find((s) => s.shareId === shareId)
      if (!slate || slate.userId !== userId || !(await atLeast(userId, slate.projectId, 'editor'))) return false
      slates.delete(slate._id)
      trash.push({ ...slate })
      return true
    },
    async isRecipesPaused(projectId) {
      return Boolean(driveOf(projectId)?.recipesPaused)
    },
    async setRecipesPaused(userId, projectId, paused) {
      if (!(await atLeast(userId, projectId, 'manager'))) throw refuse(403, 'forbidden', 'Only a manager can pause recipes here.')
      driveOf(projectId).recipesPaused = Boolean(paused)
    },
    onDeleted(fn) {
      deleted.push(fn)
    },
  })
  return {
    api,
    slates,
    projects,
    trash,
    addDrive({ ownerId, orgId = null, name = 'Drive' }) {
      const id = `p${++n}`
      projects.set(id, { _id: id, ownerId, orgId, rootId: id, parentId: null, depth: 0, name, description: '', color: null, recipesPaused: false, sharingRevision: 0 })
      return id
    },
    elsewhere,
    share(driveId, userId, role) {
      roles.set(`${userId}:${driveId}`, role)
    },
    /** A slate deleted: gone from the project's list; whether it was open to this person is known still. */
    deleteSlate(slateId) {
      trashed.set(slates.get(slateId).shareId, slates.get(slateId))
      slates.delete(slateId)
    },
    wasOpenTo: async (userId, shareId) => trashed.has(shareId) && !shut.has(`${userId}:${shareId}`) && Boolean(await roleFor(userId, trashed.get(shareId).projectId)),
    shutFor(userId, shareId) {
      shut.add(`${userId}:${shareId}`)
    },
    unshare(driveId, userId) {
      roles.delete(`${userId}:${driveId}`)
    },
    async deleteDrive(driveId) {
      for (const fn of deleted) await fn(driveId)
      for (const [id, p] of projects) if (p.rootId === driveId) projects.delete(id)
    },
  }
}
