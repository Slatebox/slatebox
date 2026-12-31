// The Meteor side of the trash (core.mjs): its collection, the service on the real stores, what
// goes when a slate is deleted for good, and the sweep that deletes slates kept 30 days and finishes what a server that
// stopped had begun.
// Delete (deleteOwnedSlate, methods/slates.js) puts a slate here; trash.list, trash.restore,
// trash.purge and trash.purgeAll (actions/slate-trash.mjs) are the Trash page's doors; an agent has the first two.
import { Meteor } from 'meteor/meteor'
import { DDPRateLimiter } from 'meteor/ddp-rate-limiter'
import { Mongo, MongoInternals } from 'meteor/mongo'
import { AgentTasks, Organizations, Projects, Slates } from '../../imports/api/common/models'
import { slateProjectRoleOf } from '../projects/access-meteor'
import { releaseUploadsOfTrash } from '../upload-removal'
import { removeSuggestionsOfSlateIds } from '../agents/suggestions-removal'
import { audit } from '../audit/recorder.mjs'
import { createTrash, PURGE_GROUP, PURGE_LEASE_MS } from './core.mjs'
import { deletedSlates } from '../deleted-slates/meteor'
import { openedRows } from '../slates-opened/store'
import { slatePictures } from '../slate-own-picture-meteor'
import { singleton } from '../singleton'
import { activeMemberships, isMemberOf } from '../teams/memberships.mjs'
import { departedHolds } from '../roster/departed-meteor'
import { staffReach } from '../roster/staff-reach-meteor'
import { isClassesTeam } from '../teams/classes-team.mjs'

// One row per deleted slate, with the slate as it was ({ slate }): read by nothing that lists or
// opens slates. The upload sweep reads it, so a picture on a slate in the trash is kept.
export const SlateTrash = new Mongo.Collection('slateTrash')

const target = (row) => ({ type: 'slate', id: row.shareId || row._id, name: row.name || 'Untitled slate' })

export const trash = createTrash({
  slates: Slates.rawCollection(),
  trash: SlateTrash.rawCollection(),
  withTransaction: (action) =>
    MongoInternals.defaultRemoteCollectionDriver().mongo.client.withSession((session) => session.withTransaction(() => action(session))),
  projectRoleOf: (board, user, { token = false } = {}) => slateProjectRoleOf(board, user, { token }),
  projectExists: async (projectId) => Boolean(await Projects.findOneAsync({ _id: projectId }, { fields: { _id: 1 } })),
  async ownedProjectIds(userId) {
    const drives = await Projects.find({ ownerId: userId, parentId: null }, { fields: { _id: 1 } }).fetchAsync()
    if (!drives.length) return []
    const rows = await Projects.find({ rootId: { $in: drives.map((drive) => drive._id) } }, { fields: { _id: 1 } }).fetchAsync()
    return [...new Set([...drives.map((drive) => drive._id), ...rows.map((row) => row._id)])]
  },
  async inTeam(userId, orgId) {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1, isOrgOwner: 1, teams: 1, isDisabled: 1 } })
    // an account its company turned off is in no team, though it keeps its place for being turned on again
    return Boolean(user) && user.isDisabled !== true && isMemberOf(user, orgId)
  },
  teamExists: async (orgId) => Boolean(await Organizations.findOneAsync({ _id: orgId }, { fields: { _id: 1 } })),
  // made for a teacher's classes by the roster, or a team with a school's LMS connected (server/lti). Only teachers and
  // LMS admins join through an LMS today; the team counts so that a student never could lose work this way
  // (teams/classes-team.mjs: a connected LMS marks the team for good, so removing the connection changes nothing)
  classesTeam: (orgId) => isClassesTeam({ organizations: Organizations.rawCollection(), ltiPlatforms: Organizations.rawDatabase().collection('ltiPlatforms') }, orgId),
  async teamsOwnedBy(userId) {
    const user = await Meteor.users.findOneAsync({ _id: userId }, { fields: { orgId: 1, isOrgOwner: 1, teams: 1 } })
    if (!user) return []
    // a class team its owner still holds after the school's roster stopped listing them is not theirs to manage (roster/departed.mjs)
    const held = (await departedHolds.holds(userId)).orgIds
    return activeMemberships(user).filter((m) => m.owner && !held.has(m.orgId)).map((m) => m.orgId)
  },
  ownerReaches: (userId, slate) => staffReach.slateRight(userId, slate),
  // An agent's or recipe's task on the slate stops: there is no slate to work on.
  // A blank slate a new-slate page made shows in My slates if it is put back (server/slates-opened).
  // The picture a public one's link showed is gone; put back, the slate gets another as somebody edits it.
  onTrashed: (row) => Promise.all([!row.checking && slatePictures.trashed(row.slate), AgentTasks.removeAsync({ slateId: row._id }), openedRows.forgetSlates(row)]),
  // a slate deleted for good keeps its ids from a new slate (server/deleted-slates)
  recordDeleted: (rows) => deletedSlates.record(rows),
  isRecorded: (id) => deletedSlates.holds({ id }),
  // (back after a report was looked at: by Slatebox, never the administrator's name in the team's log)
  onRestored: (row) => audit.record({ action: 'slate.restored', target: target(row), slateId: row.shareId || row._id, ...(row.orgId && { orgId: row.orgId }), ...(row.checking && { actor: { kind: 'system' } }) }),
  // What Delete used to remove at once, now when the 30 days are over (or the person deletes it for good). A whole group
  // of slates in each step; a step that fails is run again for each slate, or by the sweep, so every step may run twice.
  async onPurge(rows, principal) {
    // one entry a slate, once: a row whose entry is written says so
    const unlogged = rows.filter((row) => !row.purgeLogged)
    const written = unlogged.length && await audit.recordMany(unlogged.map((row) => ({
      action: 'slate.purged',
      target: target(row),
      slateId: row.shareId || row._id,
      orgId: row.orgId || null,
      ...(!principal && { actor: { kind: 'system' } }),
    })))
    if (written) {
      await SlateTrash.rawCollection().updateMany({ _id: { $in: unlogged.map((row) => row._id) } }, { $set: { purgeLogged: true } })
      unlogged.forEach((row) => { row.purgeLogged = true })
    }
    // the slates' pictures: removed after three days when nothing else shows them
    await releaseUploadsOfTrash(rows, SlateTrash.rawCollection())
    // what agents suggested on them, and what enterprise code kept of them (removal-hooks.mjs)
    await removeSuggestionsOfSlateIds(rows.map((row) => row._id))
    // their sharing, chat (by the slate's id and by its share id), comments, transcripts, versions and the rest: the one
    // list every way of deleting a slate for good uses (deleted-slates/core.mjs removeParts)
    await deletedSlates.removeParts(rows)
  },
})

/** An account is deleted: every slate of theirs in the trash goes for good, now (one being checked after a report: core.mjs keepChecked). */
export const purgeTrashOf = (userId) => trash.purgeOf(userId)

/** Someone leaves a team: its slates in their trash go to whoever takes over their slates there (core.mjs handOver). */
export const handOverTrash = (orgId, fromUserId, toUserId) => trash.handOver(orgId, fromUserId, toUserId)

// Empty the trash (trash.purgeAll) from the Trash page: a few calls a minute per person and per
// connection (a token's calls are counted by the action registry's limiter).
const emptyTrash = (name) => name === 'trash.purgeAll'
DDPRateLimiter.addRule({ type: 'method', name: emptyTrash, userId: (userId) => Boolean(userId) }, 5, 60000)
DDPRateLimiter.addRule({ type: 'method', name: emptyTrash, connectionId: () => true }, 5, 60000)

let sweeping = null
function sweepSoon() {
  if (sweeping) return sweeping
  sweeping = (async () => {
    // a few groups a run at most; the rest waits for the next one
    const onFailure = (error) => console.log('[trash] the sweep could not delete a slate; it tries again', { name: error?.name }) // eslint-disable-line no-console
    for (let batch = 0; batch < 10 && await trash.sweep(PURGE_GROUP, { onFailure }) === PURGE_GROUP; batch += 1);
  })()
    .catch((error) => console.log('[trash] sweep failed; it runs again in ten minutes', { name: error?.name })) // eslint-disable-line no-console
    .finally(() => { sweeping = null })
  return sweeping
}

// The trash's indexes are declared in server/indexes/sweeps.mjs. The sweep runs on one server (singleton), as often as a
// claim lapses (core.mjs PURGE_LEASE_MS): a deletion whose server stopped, as at every release, is finished soon after.
Meteor.startup(() => {
  singleton('trash.sweep', PURGE_LEASE_MS, sweepSoon, { firstAfterMs: 5 * 60 * 1000 })
})
