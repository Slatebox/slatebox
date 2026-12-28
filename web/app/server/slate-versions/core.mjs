// A slate's automatic versions (the Versions panel's "Recent" tab), without Meteor
// (server/slate-versions/meteor.js wires the real stores; the tests use stand-ins). The canvas sends
// one after an undo or a redo, kept when it differs enough from the last (slates.createSnapshot); the slate's owner, and a manager or
// the owner of its project, list them, open one and put one back. An agent reads and restores
// exactly what its person may: their own versions of a slate they manage, never another's.
//
// A version is the whole slate as it was. Putting one back keeps the open slate's own id, share
// id, team, owner, sharing and visibility (as the canvas's versionOnto does), saves through the
// save core (one revision, one activity entry, every open canvas shows it) and is never offered on
// a workshop slate, whose history is its workshop's revisions: there only the versions kept before a save took the notes
// away (emptied.mjs) are listed. One of those put back, on any slate, brings back the notes that went and touches nothing else.
import { leftOutOf } from '../../imports/api/common/left-out.mjs'
import { hasWorkshop } from '../../imports/api/common/workshop-notes.mjs'
import { cardIds, notesPutBack, withAnswersOf } from '../../imports/api/common/notes-back.mjs'
import { slateBoards } from '../../imports/api/common/slate-boards.mjs'
import { protectedOptions } from '../../imports/api/common/protected-options.mjs'
import { restoredMarker } from '../common/older-page-saves.mjs'
import { sharedSaveConditions, validOptionKey } from '../methods/native-slate-save.mjs'
import { EMPTIED, versionsSeenBy } from './emptied.mjs'
import { hasNotes } from './keep.mjs'

export const VERSION_LIMITS = Object.freeze({ page: 50 })
export const VERSION_WORDS = Object.freeze({
  notFound: 'Slate not found or unavailable.',
  versionNotFound: 'That version was not found.',
  notManaged: 'Only the slate\'s owner, or a manager of its project, can see and restore its versions.',
  workshop: 'This slate has a board, and no earlier version of its notes is kept, so there is nothing to put back.',
  broken: 'That version could not be read, so it cannot be restored.',
  noNotes: 'This version has no notes in it, and the slate has some, so it was not restored. Choose a version with notes. To empty the slate, delete its notes.',
  inTheApp: 'This version holds notes that were removed at once. A person puts them back in the app, where everybody who has the slate open sees them: open the slate, then Versions, then Recent.',
})

const fail = (status, code, message) => Object.assign(new Error(message), { status, code })
const iso = (value) => (value instanceof Date ? value : new Date(value ?? 0)).toISOString()

function parseVersion(row) {
  try {
    const slate = typeof row.snapshot === 'string' ? JSON.parse(row.snapshot) : null
    return slate && typeof slate === 'object' && Array.isArray(slate.nodes) ? slate : null
  } catch {
    return null
  }
}

/**
 * deps: {
 *   snapshots: { find(query, { skip, limit }) → rows newest first, count(query), findOne(query) }
 *   projectRoleOf(slate, principal) → the caller's role in the slate's project (an agent's is its person's), or null
 *   projectCan(role, right) → boolean (imports/api/common/project-roles.mjs)
 *   saveCore: the slate save core
 *   emptiedFor(userId, slate) → whether this person is told of versions kept before the notes went (emptied-for.mjs)
 *   readable(rows) → the rows without what people erased since (erased.mjs)
 *   boardChanges: who changed what on the slate's boards (server/board-changes/core.mjs createBoardChanges), or null
 *   now: the clock (a restore is later than every undo before it)
 * }
 */
export function createSlateVersions({ snapshots, projectRoleOf, projectCan, saveCore, readable = async (rows) => rows, emptiedFor = async () => true, boardChanges = null, now = Date.now }) {
  // The rule slates.createSnapshot uses: the slate's owner, or a manager or owner of its project.
  async function manages(slate, principal) {
    if (!principal?.userId || !slate) return false
    if (slate.userId === principal.userId) return true
    return Boolean(slate.projectId && projectCan(await projectRoleOf(slate, principal), 'snapshotSlates'))
  }
  async function checked(principal, slate) {
    if (!slate) throw fail(404, 'not_found', VERSION_WORDS.notFound)
    if (!await manages(slate, principal)) throw fail(403, 'forbidden', VERSION_WORDS.notManaged)
    if (hasWorkshop(slate) && !await snapshots.count(await own(principal, slate))) throw fail(409, 'workshop_slate', VERSION_WORDS.workshop)
  }
  // The versions this person sees of this slate, as the Versions panel lists them (slates.getSnapshots).
  const own = async (principal, slate) => versionsSeenBy(principal.userId, slate._id, hasWorkshop(slate), await emptiedFor(principal.userId, slate))
  async function find(principal, slate, versionId) {
    const row = await snapshots.findOne({ _id: versionId, ...await own(principal, slate) })
    if (!row) throw fail(404, 'version_not_found', VERSION_WORDS.versionNotFound)
    return (await readable([row]))[0]
  }

  const history = ({ count, since, changes }) => ({ changeCount: count, changesSince: since, changes })
  // A slate with boards answers who changed what on them, too (`changes`, newest first, by the same skip and limit), to
  // whoever sees names there (canEdit: whether they may edit the slate); its versions only to who may put them back.
  async function list(principal, slate, { skip = 0, limit = 20, canEdit = false } = {}) {
    const changed = slate && hasWorkshop(slate) ? await boardChanges?.list(slate, principal, { skip, limit, canEdit: canEdit || slate.userId === principal?.userId }) : null
    if (changed && !(await manages(slate, principal) && await snapshots.count(await own(principal, slate))))
      return { shareId: slate.shareId, count: 0, versions: [], ...history(changed) }
    await checked(principal, slate)
    const query = await own(principal, slate)
    const take = Math.min(Math.max(1, limit), VERSION_LIMITS.page)
    const [count, rows] = await Promise.all([snapshots.count(query), snapshots.find(query, { skip: Math.max(0, skip), limit: take })])
    return {
      shareId: slate.shareId,
      count,
      versions: rows.map((row) => ({ versionId: row._id, created: iso(row.created), notes: parseVersion(row)?.nodes.length ?? 0 })),
      ...(changed && history(changed)),
    }
  }

  async function get(principal, slate, { versionId }) {
    await checked(principal, slate)
    const row = await find(principal, slate, versionId)
    const version = parseVersion(row)
    if (!version) throw fail(422, 'version_unreadable', VERSION_WORDS.broken)
    return { shareId: slate.shareId, versionId: row._id, created: iso(row.created), slate: { options: version.options ?? {}, nodes: version.nodes } }
  }

  // `emptied`: a version kept before notes went, too. Pages that are open don't hear of what the server puts back: the notes would go again
  // with one of their next saves, so for now only the panel does it, which draws them on every page.
  async function restore(principal, slate, { versionId, emptied = false }) {
    await checked(principal, slate)
    const row = await find(principal, slate, versionId)
    if (row.kept === EMPTIED && !emptied) throw fail(409, 'put_back_in_the_app', VERSION_WORDS.inTheApp)
    const version = parseVersion(row)
    if (!version) throw fail(422, 'version_unreadable', VERSION_WORDS.broken)
    // The version's settings, never the slate's identity, sharing or visibility (protectedOptions).
    // The room may still hold an undo and changes from before this moment. The marker (restoredMarker) says so, and a page
    // that opens the slate draws none of them over the version. The slate's real size is the version's, or none.
    const fields = {}
    if (slate.options?.space3d) fields['options.space3d'] = null
    for (const [key, value] of Object.entries(version.options ?? {}))
      if (validOptionKey(key) && !protectedOptions.has(key) && key !== 'collabBaseline') fields['options.' + key] = value
    let put = version.nodes
    try {
      const saved = await saveCore.save({
        slateId: slate._id,
        actor: principal,
        source: 'restore',
        conditions: { userId: slate.userId ?? null, ...sharedSaveConditions(slate, principal.userId) },
        build: (current) => {
          // A slate that became a workshop since it was read is not restored over.
          if (hasWorkshop(current) !== hasWorkshop(slate)) throw fail(409, 'workshop_slate', VERSION_WORDS.workshop)
          // (kept before notes went: those come back, and nothing that stands is touched, the settings neither)
          if (row.kept === EMPTIED) {
            put = notesPutBack(current.nodes ?? [], version.nodes, row.gone ?? [], cardIds(slateBoards(current).map((board) => board.model.workshop)))
            return { set: { nodes: put, 'options.collabBaseline': restoredMarker(current, slate._id, now()) } }
          }
          // (a page that left right after an undo kept such ones: keep.mjs emptyOver)
          if (!version.nodes.length && hasNotes(current)) throw fail(409, 'empty_version', VERSION_WORDS.noNotes)
          put = withAnswersOf(current.nodes ?? [], version.nodes)
          return { set: { nodes: put, ...fields, 'options.collabBaseline': restoredMarker(current, slate._id, now()) } }
        },
      })
      const left = leftOutOf(saved.refused)
      return { ok: true, shareId: slate.shareId, versionId: row._id, revision: saved.revision, notes: put.length, ...(left && { warnings: [left] }) }
    } catch (error) {
      if (error?.code === 'save_refused') throw fail(404, 'not_found', VERSION_WORDS.notFound)
      throw error
    }
  }

  return { list, get, restore, manages }
}
