// The trash: a deleted slate is kept for 30 days and can be restored, then it is deleted for good
// (free for everyone). Meteor-free, with injected stores (raw MongoDB driver collections):
//   slates   the slates collection          trash   slateTrash (one row per deleted slate)
//   projectRoleOf(board, user, { token }) -> the person's role in the slate's project, or null
//   projectExists(projectId) -> whether the project (or folder) is still there
//   inTeam(userId, orgId) -> whether this person is in that team now
//   teamExists(orgId) -> whether the team is still there
//   classesTeam(orgId) -> whether the team holds a teacher's classes: a student's work stays the student's
//   teamsOwnedBy(userId) -> the teams this person owns
//   ownedProjectIds(userId) -> the projects and folders of every drive this person owns
//   withTransaction(fn(session))
//   onTrashed(row), onRestored(row), onPurge(rows, principal): what goes with each step (server/trash/meteor.js)
//   recordDeleted([{ _id, shareId, userId, projectId }]): records a slate as deleted for good (server/deleted-slates),
//     before anything of it is removed, so its ids are never free for a new slate
//   isRecorded(_id) -> whether it is recorded as deleted for good: such a slate never comes back
//
// A slate in the trash is out of the slates collection, so no door of the app opens it, lists it
// or finds it by its link; its sharing, comments and messages wait with it and come back on restore.
// Its ids stay its own while it waits: opening its address finds it in the trash (lookup) instead
// of making a new slate there, a first save under its id or share id is refused (holds), and a
// restore never makes a second slate with the same share id.
// Deleting for good claims the rows first (purgingAt, a lease of PURGE_LEASE_MS, and purgingBy, which call holds them), in
// one write, so they leave every list at once, two servers never delete the same slate twice and a restore never brings back
// a slate half deleted. Then they go PURGE_GROUP at a time: every step (onPurge) takes the whole group, so its cost is trips
// to the database per group, not per slate (2026-12-24: 58 slates took 35 s one by one). A group that fails is done
// again slate by slate, so one bad slate costs only itself. A server that stopped half way leaves claims that lapse: the
// sweep finishes those slates, whatever is left of their 30 days.
// Who may: the rule of Delete (slates.delete): the slate's owner, or the owner of its project. The owner of a
// team's slate is asked for as someone in that team while the team is there; one who leaves it hands these slates over
// (handOver), and one whose owner is out of the team is its owner's to manage: restored, it is theirs.
import { randomUUID } from 'node:crypto'
//
// A slate hidden while a report of it is checked (server/slate-reports) waits here too, its row marked `checking`:
// { state: 'checking' | 'removed', at }. Out of the slates collection, it is closed at every door as a deleted slate is.
// Only an administrator's decision moves it (release, remove): nobody lists it, restores it or deletes it for good, its
// owner included, and it has no purgeAt until it is removed.
import { plainSetInTurns } from '../common/plain-stored.mjs'
import { WENT_WITH_CLASS } from '../sharing/ended-class.mjs'
import { storedIn } from '../slate-save-core.mjs'

const problem = (status, code, message) => Object.assign(new Error(message), { status, code })

export const TRASH_DAYS = 30
const DAY = 86400000
// How long one server's claim on a row it is deleting for good holds; a server that stopped
// half way leaves it to the next sweep after this.
export const PURGE_LEASE_MS = 10 * 60 * 1000
const SHARE_ID = /^[A-Za-z0-9_-]{1,80}$/
// A claim older than this is written again when its slates' turn comes, so a long run keeps it.
const RENEW_AFTER_MS = 60 * 1000
// Slates deleted for good together, and the pause between two such groups, which leaves the database to others.
export const PURGE_GROUP = 50
export const PURGE_PAUSE_MS = 20
// Delete on one slate another deletion holds: looked at so many times, with this pause, before it answers being_deleted.
const HELD_LOOKS = 10
const HELD_PAUSE_MS = 200
// Empty the trash (purgeAll): slates deleted at most in one call (the Trash page's call has no such end).
export const PURGE_ALL_MAX = 1000
// How many failed removals end one run (the store is likely down: the rest go back to the trash).
export const PURGE_ALL_FAILURES = 5
// ids in one claim, and rows whose right is asked side by side
const CLAIM_IDS = 1000
const ASK_ROWS = 50
// a row of the trash without the slate it holds
const BRIEF = Object.freeze({ slate: 0 })

/**
 * What goes with a slate deleted for good, as { collection, selector }: one field each, by the slate's id or its share
 * id. Every way a slate is deleted for good removes these (deleted-slates/core.mjs removeParts); what is not here is kept
 * for a reason (scripts/slate-parts-inventory.test.mjs). The presentations made from it go there too, with their pictures
 * (methods/presentation-removal.js); here is the chat that planned them.
 */
export function purgeSelectors(row) {
  const out = [
    { collection: 'slateLinkSecrets', selector: { slateId: row._id } },
    { collection: 'slateLinkUnlocks', selector: { slateId: row._id } },
    { collection: 'slateAccess', selector: { slateId: row._id } },
    { collection: 'messages', selector: { slateId: row._id } },
    { collection: 'comments', selector: { slateId: row._id } },
    { collection: 'agentTasks', selector: { slateId: row._id } },
    { collection: 'slateSnapshots', selector: { slateId: row._id } },
    // who saved each change, with what changed: the slate's own content
    { collection: 'slateEvents', selector: { slateId: row._id } },
    { collection: 'boardChanges', selector: { slateId: row._id } },
    // what agents, imports and undo saved on it, whoever they worked for (edit-receipts.mjs)
    { collection: 'slateOperationRuns', selector: { slateId: row._id } },
    // boards deleted from it that could still be brought back
    { collection: 'boardsAway', selector: { slateId: row._id } },
    // a workshop's live room (its _id is the share id; slateId the slate's)
    { collection: 'workshopRooms', selector: { slateId: row._id } },
    // a guest's receipt for the slate, chat cards waiting to land on it, its icon credits, old approval asks
    { collection: 'guestViews', selector: { slateId: row._id } },
    { collection: 'pendingChatCards', selector: { slateId: row._id } },
    { collection: 'iconCreditLegends', selector: { _id: row._id } },
    { collection: 'approvalRequests', selector: { slateId: row._id } },
    // enterprise: agents connected to the slate, its integration settings, linked documents, synced cards, recipe notes
    { collection: 'mcpConnections', selector: { slateId: row._id } },
    { collection: 'integrationSlateSettings', selector: { _id: row._id } },
    { collection: 'googleDocLinks', selector: { slateId: row._id } },
    { collection: 'googleSlateFiles', selector: { slateId: row._id } },
    { collection: 'syncedCards', selector: { slateId: row._id } },
    { collection: 'recipeNotes', selector: { slateId: row._id } },
    // designs being made for it (their words and drafts; else gone after half an hour)
    { collection: 'designRuns', selector: { boardId: row._id } },
    // what its shared link showed (the link's own row and its files: shared-links/meteor.js, told before this)
    { collection: 'sharedLinkVersions', selector: { slateId: row._id } },
    { collection: 'designPages', selector: { boardId: row._id } },
  ]
  if (typeof row.shareId === 'string' && row.shareId) {
    out.push({ collection: 'messages', selector: { slateShareId: row.shareId } })
    out.push({ collection: 'transcripts', selector: { slateShareId: row.shareId } })
    out.push({ collection: 'slatePresentationConversations', selector: { slateShareId: row.shareId } })
    // the agent's conversation on the slate, and the oldest collaboration rows (their slateId is the share id)
    out.push({ collection: 'aiContent', selector: { slateShareId: row.shareId } })
    out.push({ collection: 'collaboration', selector: { slateId: row.shareId } })
  }
  return out
}

// What a list of the trash shows of a row: never the slate's content.
export const trashEntry = (row) => ({
  shareId: row.shareId,
  name: row.name || 'Untitled slate',
  projectId: row.projectId || null,
  deletedAt: new Date(row.trashedAt).toISOString(),
  // (a slate being checked has no end date yet)
  purgeAt: row.purgeAt ? new Date(row.purgeAt).toISOString() : null,
})

const CHECKING_WORDS = 'This slate is being checked.'

export function createTrash({
  slates,
  trash,
  withTransaction,
  projectRoleOf = null,
  projectExists = async () => true,
  ownedProjectIds = async () => [],
  inTeam = async () => true,
  teamExists = async () => true,
  classesTeam = async () => false,
  teamsOwnedBy = async () => [],
  // may a team's owner have this slate of someone else's (roster/staff-reach.mjs slateRight: a roster student's only while
  // they are present staff on that student's roster)
  ownerReaches = async () => true,
  onTrashed = async () => {},
  onRestored = async () => {},
  onPurge = async () => {},
  recordDeleted = async () => {},
  isRecorded = async () => true,
  now = Date.now,
  days = TRASH_DAYS,
  pause = (ms = PURGE_PAUSE_MS) => new Promise((resolve) => { setTimeout(resolve, ms) }),
}) {
  // What mayManage asks of the database. Over a list, the same people, teams and projects come up again and again:
  // askedOnce() keeps each answer for that list (never longer, so a right that ends counts from the next list on).
  const asks = { inTeam, teamExists, classesTeam, teamsOwnedBy, projectRoleOf, ownerReaches }
  function askedOnce() {
    const kept = new Map()
    const once = (name, ask, keyOf = (...args) => args) => (...args) => {
      const key = JSON.stringify([name, ...keyOf(...args)])
      if (!kept.has(key)) kept.set(key, ask(...args))
      return kept.get(key)
    }
    return {
      inTeam: once('inTeam', inTeam),
      teamExists: once('teamExists', teamExists),
      classesTeam: once('classesTeam', classesTeam),
      teamsOwnedBy: once('teamsOwnedBy', teamsOwnedBy),
      // both rules look at whose slate it is and its project, never at which slate
      projectRoleOf: projectRoleOf && once('projectRoleOf', projectRoleOf, (board, user, { token }) => [board.projectId, board.userId, user._id, token]),
      ownerReaches: once('ownerReaches', ownerReaches, (userId, slate) => [userId, slate.userId, slate.projectId]),
    }
  }

  /** Moves the slate out of the slates collection into the trash. Answers the row, or null when it is gone already. */
  // checking: why it is here is a report, not a delete: { state } (see the top of this file). What waits on it stays: a task
  // goes on when it is back.
  async function put(slate, { by = null, checking = null } = {}) {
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
        ...(checking?.state !== 'checking' && { purgeAt: new Date(at + days * DAY) }),
        ...(checking && { checking: { ...checking, at: new Date(at) } }),
        slate: full,
        // held for someone off a school's roster (roster/held-slates.mjs): held in the trash too
        ...(full.heldOwnerId !== undefined && { heldOwnerId: full.heldOwnerId, held: full.held }),
      }
      await trash.replaceOne({ _id: full._id }, row, { upsert: true, session })
      await slates.deleteOne({ _id: full._id }, { session })
    })
    if (row && checking?.state !== 'checking') await onTrashed(row)
    return row
  }

  // A team's slate whose owner is out of the team, which is still there. Not in a teacher's classes: a student who changes
  // class or teacher keeps what they deleted, and the teacher before never gets it.
  const ownerLeft = async (row, ask = asks) => Boolean(row.orgId && row.userId) && !await ask.inTeam(row.userId, row.orgId) &&
    await ask.teamExists(row.orgId) && !await ask.classesTeam(row.orgId)

  // The rule of Delete: the slate's owner (a team's slate: while they are in that team, or it is gone), the team's owner for
  // one whose owner left it, or the owner of the project it was in.
  async function mayManage(principal, row, ask = asks) {
    if (!principal?.userId || !row || row.checking) return false
    // held for this person while they are off a school's roster (roster/held-slates.mjs): not theirs to restore or delete
    if (row.heldOwnerId && row.heldOwnerId === principal.userId) return false
    if (row.userId === principal.userId && !await ownerLeft(row, ask)) return true
    if (row.orgId && row.userId !== principal.userId && (await ask.teamsOwnedBy(principal.userId)).includes(row.orgId) && await ownerLeft(row, ask) &&
      await ask.ownerReaches(principal.userId, { _id: row._id, userId: row.userId, projectId: row.projectId ?? null })) return true
    if (!row.projectId || !ask.projectRoleOf) return false
    const role = await ask.projectRoleOf({ _id: row._id, userId: row.userId, orgId: row.orgId, projectId: row.projectId }, { _id: principal.userId }, { token: principal.kind === 'agent' })
    return role === 'owner'
  }

  // Of these rows, in their order, those this person may delete for good or restore; most: enough once there are so many.
  async function manageable(principal, rows, { ask = askedOnce(), most = Infinity } = {}) {
    const out = []
    for (let i = 0; i < rows.length && out.length < most; i += ASK_ROWS) {
      const some = rows.slice(i, i + ASK_ROWS)
      const may = await Promise.all(some.map((row) => mayManage(principal, row, ask)))
      out.push(...some.filter((_row, k) => may[k]))
    }
    return out
  }

  const notInTrash = () => problem(404, 'not_found', 'There is no slate with that id in the trash.')
  async function mustManage(principal, row) {
    if (!await mayManage(principal, row)) {
      const role = row.projectId && projectRoleOf ? await projectRoleOf({ _id: row._id, userId: row.userId, orgId: row.orgId, projectId: row.projectId }, { _id: principal.userId }, { token: principal.kind === 'agent' }) : null
      if (!role) throw notInTrash()
      throw problem(403, 'forbidden', 'Only the slate\'s owner, or the owner of its project, can restore it or delete it for good.')
    }
    return row
  }

  async function rowFor(principal, shareId, { brief = false } = {}) {
    if (typeof shareId !== 'string' || !SHARE_ID.test(shareId)) throw notInTrash()
    const row = await trash.findOne({ shareId }, brief ? { projection: BRIEF } : {})
    if (!row) throw notInTrash()
    if (row.checking) throw principal?.userId && row.userId === principal.userId ? problem(423, 'slate_checking', CHECKING_WORDS) : notInTrash()
    return mustManage(principal, row)
  }

  // Whose slates in the team's trash its owner manages: everyone's who is out of the team.
  async function leaversOf(orgId, ownerId) {
    const ids = new Set((await trash.find({ orgId, userId: { $ne: ownerId } }, { projection: { _id: 1, userId: 1 } }).toArray()).map((row) => row.userId).filter(Boolean))
    const out = []
    for (const id of ids) if (!await inTeam(id, orgId)) out.push(id)
    return out
  }

  // The rows this person's trash holds: their own, those of the projects they own, and leavers' in the teams they own (each is
  // still checked by mayManage, the rule of the single Delete for good). Rows being deleted are not.
  async function scopeOf(principal) {
    const projects = await ownedProjectIds(principal.userId)
    const left = []
    for (const orgId of await teamsOwnedBy(principal.userId)) {
      const ids = await leaversOf(orgId, principal.userId)
      if (ids.length) left.push({ orgId, userId: { $in: ids } })
    }
    return { $or: [{ userId: principal.userId }, ...left, ...(projects.length ? [{ projectId: { $in: projects } }] : [])], purgingAt: { $exists: false }, checking: { $exists: false } }
  }

  /** How many slates in the trash this person may delete for good: what Empty the trash deletes. */
  async function count(principal, scope = null) {
    const rows = await trash.find(scope || await scopeOf(principal), { projection: { _id: 1, userId: 1, orgId: 1, projectId: 1, heldOwnerId: 1, checking: 1 } }).toArray()
    return (await manageable(principal, rows)).length
  }

  /** The slates in the trash this person may restore: their own, those of the projects they own, and leavers' in the teams they own. */
  async function list(principal, { limit = 100 } = {}) {
    if (!principal?.userId) return { slates: [], total: 0 }
    const scope = await scopeOf(principal)
    const rows = await trash.find(
      scope,
      { projection: BRIEF, sort: { trashedAt: -1 }, limit: Math.min(Math.max(limit, 1), 200) }
    ).toArray()
    const ask = askedOnce()
    const teams = await ask.teamsOwnedBy(principal.userId)
    const out = []
    for (const row of await manageable(principal, rows, { ask })) {
      out.push({ ...trashEntry(row), yours: row.userId === principal.userId || (teams.includes(row.orgId) && await ownerLeft(row, ask)) })
    }
    return { slates: out, keptDays: days, total: rows.length < Math.min(Math.max(limit, 1), 200) ? out.length : await count(principal, scope) }
  }

  /**
   * Puts the slate back where it was: in its project when that is still there, else among its owner's slates.
   * One whose owner is out of its team goes to the person who restores it (formerOwnerId kept).
   */
  async function restore(principal, shareId) {
    const row = await rowFor(principal, shareId)
    const out = await bringBack(row, row.userId !== principal.userId && await ownerLeft(row) ? { userId: principal.userId, formerOwnerId: row.userId } : {}, { checking: { $exists: false } })
    await onRestored(row, principal)
    return out
  }

  // The slate back in the slates collection as it was, with `changes`; `still` is what must hold of its row until then.
  async function bringBack(row, changes, still) {
    // (its drawings are read here, before the transaction starts; one that can't be read comes back as it was)
    const back = await plainSetInTurns({ ...row.slate, ...changes }, { stored: { ...storedIn(row.slate), holds: () => false } })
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
      // Its share id is its address, and chat, sign-offs and presentations find it by it: never two.
      if (back.shareId && await slates.findOne({ shareId: back.shareId }, { projection: { _id: 1 }, session }))
        throw problem(409, 'share_id_taken', 'Another slate has this slate\'s address now, so it cannot come back.')
      // The account it was from, or is held for, was deleted since the row was read: it comes back without that id
      // (account-data/private-rows.mjs).
      const whose = (await trash.findOne({ _id: row._id }, { projection: { 'slate.formerOwnerId': 1, 'slate.heldOwnerId': 1, [`slate.${WENT_WITH_CLASS}`]: 1, 'slate.options.isPublic': 1, 'slate.options.isUnlisted': 1, 'slate.options.isPrivate': 1 }, session }))?.slate
      if (row.slate?.formerOwnerId && back.formerOwnerId === row.slate.formerOwnerId && !whose?.formerOwnerId) delete back.formerOwnerId
      if (back.heldOwnerId && !whose?.heldOwnerId) back.heldOwnerId = null
      // Its class was ended since the row was read: it comes back shut, with the mark (sharing/ended-class.mjs).
      if (whose?.[WENT_WITH_CLASS]) {
        const { isPublic = false, isUnlisted = false, isPrivate = true } = whose.options || {}
        Object.assign(back, { [WENT_WITH_CLASS]: whose[WENT_WITH_CLASS], options: { ...back.options, isPublic, isUnlisted, isPrivate } })
      }
      // Only a row no server is deleting for good comes back (purgeRow claims it first).
      const taken = await trash.deleteOne({ _id: row._id, purgingAt: { $exists: false }, ...still }, { session })
      if (!taken?.deletedCount) throw problem(409, 'being_deleted', 'This slate is being deleted for good, so it cannot come back.')
      await slates.insertOne(back, { session })
    })
    return { shareId: row.shareId, restored: true, projectId }
  }

  /** The row of a slate that is being checked, or was removed after it; null for any other. */
  const checked = (slateId) => (typeof slateId === 'string' && slateId ? trash.findOne({ _id: slateId, checking: { $exists: true }, purgingAt: { $exists: false } }) : null)

  /** The slate itself as the trash holds it (any row of it), for an administrator who decides on a report; null when it is not there. */
  const kept = async (slateId) => (typeof slateId === 'string' && slateId ? (await trash.findOne({ _id: slateId, purgingAt: { $exists: false } }))?.slate ?? null : null)

  /**
   * An administrator found nothing wrong: the slate is back as it was, with its owner's sharing, comments and versions.
   * One whose owner deleted their account meanwhile goes for good instead (keepChecked). Null when it is not there.
   */
  async function release(slateId, principal = null) {
    const row = await checked(slateId)
    if (!row) return null
    if (row.ownerGone) {
      await purgeRow(row)
      return { shareId: row.shareId, restored: false, gone: true }
    }
    // its owner had deleted it: it is theirs in the trash again, not open to everyone
    if (row.checking.ended) {
      await trash.updateOne({ _id: row._id, checking: { $exists: true } }, { $set: { purgeAt: new Date(Math.max(new Date(row.checking.ended).getTime(), now() + DAY)) }, $unset: { checking: '' } })
      return { shareId: row.shareId, restored: false, trashed: true }
    }
    const out = await bringBack(row, {}, { checking: { $exists: true } })
    await onRestored(row, principal)
    return out
  }

  /**
   * A slate its owner deleted while a report of it waited: the row becomes a checked one, so it is not restored before
   * a person decided. Null when no such slate is in the trash (or it is checked already).
   */
  async function take(slateId, { state = 'checking' } = {}) {
    if (typeof slateId !== 'string' || !slateId) return null
    // (ended: when its owner's 30 days end, for release to give back)
    const own = await trash.findOne({ _id: slateId, checking: { $exists: false }, purgingAt: { $exists: false } }, { projection: { purgeAt: 1 } })
    if (!own) return null
    const done = await trash.updateOne({ _id: slateId, checking: { $exists: false }, purgingAt: { $exists: false } },
      { $set: { checking: { state, at: new Date(now()), ended: own.purgeAt || null }, ...(state !== 'checking' && { purgeAt: new Date(now() + days * DAY) }) }, ...(state === 'checking' && { $unset: { purgeAt: '' } }) })
    return done?.matchedCount ? checked(slateId) : null
  }

  /** An administrator removed a checked slate: its 30 days start, and until they end only release brings it back. */
  async function remove(slateId) {
    const row = await checked(slateId)
    if (!row) return null
    const at = now()
    const next = { checking: { ...row.checking, state: 'removed', at: new Date(at) }, purgeAt: new Date(at + days * DAY) }
    await trash.updateOne({ _id: row._id, checking: { $exists: true } }, { $set: next })
    await onTrashed(row)
    return { ...row, ...next }
  }

  /** An account is deleted: what is being checked is kept until it is decided, `days` at most, then deleted for good. */
  async function keepChecked(userId) {
    const rows = await trash.find({ userId, checking: { $exists: true } }, { projection: { _id: 1, purgeAt: 1 } }).toArray()
    for (const row of rows) await trash.updateOne({ _id: row._id }, { $set: { ownerGone: true, purgeAt: row.purgeAt || new Date(now() + days * DAY) } })
    return rows.length
  }

  /**
   * Someone leaves a team: its slates in their trash go to the person who takes over their slates there, with
   * the days each has left, as their other slates in the team do (formerOwnerId kept). Not in a teacher's
   * classes: what a student deleted stays theirs, however they leave. Answers how many.
   */
  async function handOver(orgId, fromUserId, toUserId) {
    if (![orgId, fromUserId, toUserId].every((id) => typeof id === 'string' && id) || fromUserId === toUserId) return 0
    if (await classesTeam(orgId)) return 0
    const moved = await trash.updateMany({ userId: fromUserId, orgId }, { $set: { userId: toUserId, 'slate.userId': toUserId, 'slate.formerOwnerId': fromUserId } })
    return moved?.modifiedCount || 0
  }

  // Rows no server is deleting, or whose server stopped (its claim lapsed).
  const unclaimed = () => ({ $or: [{ purgingAt: { $exists: false } }, { purgingAt: { $lt: new Date(now() - PURGE_LEASE_MS) } }] })

  /**
   * Claims these rows (each as it was read) for deleting for good. The write asks again for what the right to delete them
   * was read from (whose, which team, which project, held or not, being checked or not), so a row that changed since is not taken, nor one a restore
   * or another server took. Only rows that carry the claim answered here may go on.
   */
  async function claim(rows) {
    const by = randomUUID()
    for (let i = 0; i < rows.length; i += CLAIM_IDS) {
      const alike = new Map()
      for (const { _id, userId = null, orgId = null, projectId = null, heldOwnerId = null, checking } of rows.slice(i, i + CLAIM_IDS)) {
        const key = JSON.stringify([userId, orgId, projectId, heldOwnerId, checking?.state ?? null])
        if (!alike.has(key)) alike.set(key, { _id: { $in: [] }, userId, orgId, projectId, heldOwnerId, 'checking.state': checking?.state ?? null })
        alike.get(key)._id.$in.push(_id)
      }
      await trash.updateMany({ $and: [unclaimed(), { $or: [...alike.values()] }] }, { $set: { purgingAt: new Date(now()), purgingBy: by } })
    }
    return by
  }

  // Back in the trash whole: rows this call claimed and has not begun. Never one that carried a claim before: a server
  // that stopped may have begun it, so it is only ever finished. Answers how many could be let go.
  async function letGo(rows, by) {
    const whole = rows.filter((row) => !row.purgingAt)
    if (whole.length) await trash.updateMany({ _id: { $in: whole.map((row) => row._id) }, purgingBy: by }, { $unset: { purgingAt: '', purgingBy: '' } })
    return whole.length
  }

  // Everything of these claimed slates, their own rows last (a server that stops before that leaves them to the sweep).
  // Their ids go to the record of slates deleted for good first: the trash holds them until the rows go. Answers how many
  // are gone: a run slower than its claim leaves the rows to the server that took them over.
  async function removeGroup(rows, by, principal) {
    await recordDeleted(rows.map((row) => ({ _id: row._id, shareId: row.shareId || null, userId: row.userId, projectId: row.projectId })))
    await onPurge(rows, principal)
    const _id = { $in: rows.map((row) => row._id) }
    const gone = await trash.deleteMany({ _id, purgingBy: by })
    if (gone?.deletedCount === rows.length) return rows.length
    return rows.length - (await trash.find({ _id }, { projection: { _id: 1 } }).toArray()).length
  }

  /**
   * Deletes for good the rows claimed as by, a group at a time. checked: the person must still have the right to each as its
   * group's turn comes, else it is let go. Answers { purged, failed, taken, left }: gone now; begun and not finished (their
   * claims lapse and the sweep finishes them); begun, and another server's to finish; and not begun: back in the trash after
   * PURGE_ALL_FAILURES failures, or not known because the store stopped answering.
   */
  async function removeClaimed(rows, by, { principal = null, checked = false, group = PURGE_GROUP, onFailure = () => {} } = {}) {
    const out = { purged: 0, failed: 0, taken: 0, left: 0 }
    let claimedAt = now()
    for (let i = 0; i < rows.length; i += group) {
      if (i) await pause()
      const some = rows.slice(i, i + group)
      let mine = []
      try {
        if (out.failed >= PURGE_ALL_FAILURES) {
          out.left = await letGo(rows.slice(i), by)
          out.failed += rows.length - i - out.left
          return out
        }
        const held = { _id: { $in: some.map((row) => row._id) }, purgingBy: by }
        if (now() - claimedAt > RENEW_AFTER_MS) {
          claimedAt = now()
          await trash.updateMany({ _id: { $in: rows.slice(i).map((row) => row._id) }, purgingBy: by }, { $set: { purgingAt: new Date(claimedAt) } })
        }
        mine = await trash.find(held, { projection: BRIEF }).toArray()
        if (checked) {
          const may = new Set((await manageable(principal, mine)).map((row) => row._id))
          await letGo(some.filter((row) => !may.has(row._id)), by)
          mine = mine.filter((row) => may.has(row._id))
        }
      } catch (error) {
        // the store does not answer: what is claimed stays so, and the sweep finishes it. Which these are is not known (a
        // restore may have taken one), so none is counted as being deleted
        onFailure(error)
        out.left += rows.length - i
        return out
      }
      if (!mine.length) continue
      // the files a row names, as the reference check stamped it (common/file-keys.mjs): the claim's own write dropped the stamp
      const files = new Map(some.map((row) => [row._id, row.fileKeys]))
      mine = mine.map((row) => (Array.isArray(files.get(row._id)) ? { ...row, fileKeys: files.get(row._id) } : row))
      try {
        const gone = await removeGroup(mine, by, principal)
        out.purged += gone
        out.taken += mine.length - gone
        continue
      } catch (error) {
        if (mine.length === 1) {
          out.failed += 1
          onFailure(error, mine[0])
          continue
        }
      }
      // one of them failed: each on its own, until too many do
      for (let k = 0; k < mine.length; k += 1) {
        if (out.failed >= PURGE_ALL_FAILURES) {
          out.failed += mine.length - k
          break
        }
        try {
          const gone = await removeGroup([mine[k]], by, principal)
          out.purged += gone
          out.taken += 1 - gone
        } catch (error) {
          out.failed += 1
          onFailure(error, mine[k])
        }
      }
    }
    return out
  }

  /** As removeClaimed, and a slate that is left is an error (the first one met), once the others went. */
  async function removeOrThrow(rows, principal = null) {
    let first = null
    const out = await removeClaimed(rows, await claim(rows), { principal, onFailure: (error) => { first ??= error } })
    if (first) throw first
    return out.purged
  }

  /**
   * Deletes a slate in the trash for good, with its sharing, comments and messages. The row is
   * claimed first: answers false, and deletes nothing, when another server holds it or a restore
   * took it.
   */
  const purgeRow = async (row, principal = null) => (await removeOrThrow([row], principal)) === 1

  /**
   * One slate for good. Answers purged: true only once it is gone. When this call could not take the row, it looks what
   * became of it: restored (404), someone else's now (403), or held by another deletion, which it waits for a moment. Still
   * there then and begun, or begun here and failed half way: being_deleted (409); the sweep finishes those. One the other deletion
   * has not begun is delete_waiting (409): it may be back in the trash if that deletion stops before it.
   */
  async function purge(principal, shareId, { onFailure = () => {} } = {}) {
    let row = await rowFor(principal, shareId, { brief: true })
    const { _id } = row
    const answer = { shareId: row.shareId, purged: true }
    const unfinished = () => problem(409, 'being_deleted', 'This slate is out of the trash and still being deleted for good. Slatebox finishes it by itself.')
    for (let look = 0; look < HELD_LOOKS; look += 1) {
      if (look) await pause(HELD_PAUSE_MS)
      try {
        if (await purgeRow(row, principal)) return answer
      } catch (error) {
        const left = await trash.findOne({ _id }, { projection: { _id: 1, purgingAt: 1 } }).catch(() => null)
        if (!left?.purgingAt) throw error
        onFailure(error)
        throw unfinished()
      }
      row = await trash.findOne({ _id }, { projection: BRIEF })
      if (!row) {
        // gone is what is on record: a slate restored and put in the trash again between these looks is found in neither
        if (await slates.findOne({ _id }, { projection: { _id: 1 } }) || !await isRecorded(_id)) throw notInTrash()
        return answer
      }
      await mustManage(principal, row)
    }
    if (await isRecorded(_id)) throw unfinished()
    throw problem(409, 'delete_waiting', 'Another deletion has this slate too and has not come to it yet. If it stops before that, the slate may be back in the trash.')
  }

  /**
   * Empty the trash: deletes for good every slate in it this person may delete for good one by
   * one (mayManage, the rule of trash.purge), with the same removals (onPurge), never
   * another person's slate they could not. All of them are claimed at once, so they leave the trash
   * together, and the answer comes when they are gone; at most max a call ({ more: true }: call again).
   * A row another server is deleting is left to it. Run again it finds nothing and answers { purged: 0 }.
   * A slate whose removals fail stops nothing else: it is counted in failed (its claim lapses and
   * the sweep finishes it), and the answer still says how many went. After PURGE_ALL_FAILURES
   * failures the call stops, and what it had not begun is back in the trash ({ more: true }).
   */
  async function purgeAll(principal, { max = PURGE_ALL_MAX, batch = PURGE_GROUP, onFailure = () => {} } = {}) {
    if (!principal?.userId) return { purged: 0, failed: 0, more: false }
    const all = await trash.find(await scopeOf(principal), { projection: BRIEF }).toArray()
    all.sort((a, b) => (a._id < b._id ? -1 : 1))
    const mine = await manageable(principal, all, { most: max + 1 })
    const rows = mine.slice(0, max)
    const { purged, failed, taken, left } = await removeClaimed(rows, await claim(rows), { principal, checked: true, group: batch, onFailure })
    return { purged, failed: failed + taken, more: mine.length > max || left > 0 }
  }

  /**
   * A slate's address (share id, id or url name) as the trash knows it: null when no slate in the
   * trash has it, else { inTrash, mayRestore, entry } (mayRestore: this person may restore it).
   */
  async function lookup(principal, key) {
    if (typeof key !== 'string' || !SHARE_ID.test(key)) return null
    const row = await trash.findOne({ $or: [{ shareId: key }, { _id: key }, { 'slate.options.url_name': key }] }, { projection: { slate: 0 } })
    if (!row) return null
    // one being deleted for good is not coming back
    return { inTrash: true, mayRestore: !row.purgingAt && await mayManage(principal, row), entry: trashEntry(row),
      ...(row.checking && { checking: { state: row.checking.state, yours: Boolean(principal?.userId) && row.userId === principal.userId, slateId: row._id } }) }
  }

  /** Whether a slate in the trash has this id or this share id: a new slate may take neither. */
  async function holds({ id = null, shareId = null } = {}) {
    const or = [...(typeof id === 'string' && id ? [{ _id: id }] : []), ...(typeof shareId === 'string' && shareId ? [{ shareId }] : [])]
    if (!or.length) return false
    return Boolean(await trash.findOne({ $or: or }, { projection: { _id: 1 } }))
  }

  /** Rows whose 30 days are over, and those a server that stopped had begun to delete for good, whatever is left of theirs. */
  const due = (limit = PURGE_GROUP) => trash.find({
    $or: [{ purgeAt: { $lte: new Date(now()) }, purgingAt: { $exists: false } }, { purgingAt: { $lt: new Date(now() - PURGE_LEASE_MS) } }],
  }, { projection: BRIEF, limit }).toArray()

  // The sweep answers how many rows it looked at (a full batch: there may be more), and deletes
  // only those it claims. One that fails waits for its claim to lapse, so it never holds up the others.
  async function sweep(limit = PURGE_GROUP, { onFailure = () => {} } = {}) {
    const rows = await due(limit)
    if (rows.length) await removeClaimed(rows, await claim(rows), { onFailure })
    return rows.length
  }

  /**
   * An account is deleted: every slate of theirs in the trash goes for good, now. One that fails keeps none of the others,
   * and is an error at the end, so the account's deletion knows a slate is left. Answers how many went.
   */
  async function purgeOf(userId) {
    if (typeof userId !== 'string' || !userId) return 0
    // a slate being checked after a report waits for the decision, `days` at most (keepChecked), whatever fails below
    await keepChecked(userId)
    const rows = await trash.find({ userId, checking: { $exists: false } }, { projection: BRIEF }).toArray()
    return rows.length ? removeOrThrow(rows) : 0
  }

  return { put, list, count, handOver, restore, purge, purgeAll, purgeRow, purgeOf, sweep, due, mayManage, lookup, holds, checked, kept, release, remove, take, keepChecked }
}
