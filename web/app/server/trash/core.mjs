// The trash: a deleted slate is kept for 30 days and can be restored, then it is deleted for good
// (free for everyone). Meteor-free, with injected stores (raw MongoDB driver collections):
//   slates   the slates collection          trash   slateTrash (one row per deleted slate)
//   projectRoleOf(board, user, { token }) -> the person's role in the slate's project, or null
//   projectExists(projectId) -> whether the project (or folder) is still there
//   ownedProjectIds(userId) -> the projects and folders of every drive this person owns
//   withTransaction(fn(session))
//   onTrashed(row), onRestored(row), onPurge(row): what goes with each step (server/trash/meteor.js)
//
// A slate in the trash is out of the slates collection, so no door of the app opens it, lists it
// or finds it by its link; its sharing, comments and messages wait with it and come back on restore.
// Who may: the rule of Delete (slates.delete): the slate's owner, or the owner of its project.
const problem = (status, code, message) => Object.assign(new Error(message), { status, code })

export const TRASH_DAYS = 30
const DAY = 86400000
const SHARE_ID = /^[A-Za-z0-9_-]{1,80}$/

// What a list of the trash shows of a row: never the slate's content.
export const trashEntry = (row) => ({
  shareId: row.shareId,
  name: row.name || 'Untitled slate',
  projectId: row.projectId || null,
  deletedAt: new Date(row.trashedAt).toISOString(),
  purgeAt: new Date(row.purgeAt).toISOString(),
})

export function createTrash({
  slates,
  trash,
  withTransaction,
  projectRoleOf = null,
  projectExists = async () => true,
  ownedProjectIds = async () => [],
  onTrashed = async () => {},
  onRestored = async () => {},
  onPurge = async () => {},
  now = Date.now,
  days = TRASH_DAYS,
}) {
  /** Moves the slate out of the slates collection into the trash. Answers the row, or null when it is gone already. */
  async function put(slate, { by = null } = {}) {
    let row = null
    await withTransaction(async (session) => {
      const full = await slates.findOne({ _id: slate._id }, { session })
      if (!full) return
      const at = now()
      row = {
        _id: full._id,
        shareId: full.shareId || null,
        userId: full.userId || null,
        orgId: full.orgId || null,
        projectId: full.projectId || null,
        name: full.options?.name || 'Untitled slate',
        trashedAt: new Date(at),
        trashedBy: by,
        purgeAt: new Date(at + days * DAY),
        slate: full,
      }
      await trash.replaceOne({ _id: full._id }, row, { upsert: true, session })
      await slates.deleteOne({ _id: full._id }, { session })
    })
    if (row) await onTrashed(row)
    return row
  }

  // The rule of Delete: the slate's owner, or the owner of the project it was in.
  async function mayManage(principal, row) {
    if (!principal?.userId || !row) return false
    if (row.userId === principal.userId) return true
    if (!row.projectId || !projectRoleOf) return false
    const role = await projectRoleOf({ _id: row._id, userId: row.userId, orgId: row.orgId, projectId: row.projectId }, { _id: principal.userId }, { token: principal.kind === 'agent' })
    return role === 'owner'
  }

  async function rowFor(principal, shareId) {
    if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) throw problem(404, 'not_found', 'There is no slate with that id in the trash.')
    const row = await trash.findOne({ shareId })
    if (!row) throw problem(404, 'not_found', 'There is no slate with that id in the trash.')
    if (!await mayManage(principal, row))
      throw problem(403, 'forbidden', 'Only the slate\'s owner, or the owner of its project, can restore it or delete it for good.')
    return row
  }

  /** The slates in the trash this person may restore: their own, and those of the projects they own. */
  async function list(principal, { limit = 100 } = {}) {
    if (!principal?.userId) return { slates: [] }
    const projects = await ownedProjectIds(principal.userId)
    const rows = await trash.find(
      { $or: [{ userId: principal.userId }, ...(projects.length ? [{ projectId: { $in: projects } }] : [])] },
      { projection: { slate: 0 }, sort: { trashedAt: -1 }, limit: Math.min(Math.max(limit, 1), 200) }
    ).toArray()
    const out = []
    for (const row of rows) if (await mayManage(principal, row)) out.push({ ...trashEntry(row), yours: row.userId === principal.userId })
    return { slates: out, keptDays: days }
  }

  /** Puts the slate back where it was: in its project when that is still there, else among its owner's slates. */
  async function restore(principal, shareId) {
    const row = await rowFor(principal, shareId)
    const back = { ...row.slate }
    let projectId = back.projectId || null
    if (projectId && !await projectExists(projectId)) {
      delete back.projectId
      projectId = null
    }
    await withTransaction(async (session) => {
      // A vanity address another slate took meanwhile stays with that slate.
      const url = back.options?.url_name
      if (url && await slates.findOne({ 'options.url_name': url }, { projection: { _id: 1 }, session })) {
        back.options = { ...back.options }
        delete back.options.url_name
      }
      if (await slates.findOne({ _id: back._id }, { projection: { _id: 1 }, session }))
        throw problem(409, 'already_restored', 'This slate is back already.')
      await slates.insertOne(back, { session })
      await trash.deleteOne({ _id: row._id }, { session })
    })
    await onRestored(row, principal)
    return { shareId: row.shareId, restored: true, projectId }
  }

  /** Deletes a slate in the trash for good, with its sharing, comments and messages. */
  async function purgeRow(row, principal = null) {
    await onPurge(row, principal)
    await trash.deleteOne({ _id: row._id })
  }

  async function purge(principal, shareId) {
    const row = await rowFor(principal, shareId)
    await purgeRow(row, principal)
    return { shareId: row.shareId, purged: true }
  }

  /** Rows whose 30 days are over (the hourly sweep), or every row of one account (when it is deleted). */
  const due = (limit = 50) => trash.find({ purgeAt: { $lte: new Date(now()) } }, { limit }).toArray()
  const ofOwner = (userId) => trash.find({ userId }).toArray()

  async function sweep(limit = 50) {
    let purged = 0
    for (const row of await due(limit)) {
      await purgeRow(row)
      purged += 1
    }
    return purged
  }

  return { put, list, restore, purge, purgeRow, sweep, due, ofOwner, mayManage }
}
