// The Meteor side of live-recheck.mjs: a slate's subscription (comments, chat, agent runs,
// transcripts, the names beside comments) stops when the slate's sharing changes so that this
// person may no longer read it, or when its link's end date passes. The Share window's rows (slateAccess) stop
// when its person may no longer manage the sharing.
import { Meteor } from 'meteor/meteor'
import { Permissions, ProjectAccess, Projects, SlateAccess, Slates } from '../../imports/api/common/models'
import { canReadSlate, findSlate } from '../common/slate-access'
import { projectAccess } from '../projects/access-meteor'
import { linkOwnerFor } from '../sharing/link-owner'
import { nextLinkEnd, watchSlateAccess } from './live-recheck.mjs'
import { regularPass } from './regular-pass-meteor'

const slateSharing = (slateId, onChange) => Slates.find({ _id: slateId }, { fields: { sharingRevision: 1 } })
  .observeChangesAsync({ changed: onChange, removed: onChange })

/** Watches cursors together: onChange() at each change after they are open. → { stop() } */
async function watchAll(cursors, onChange) {
  let open = false
  const heard = () => { if (open) onChange() }
  const handles = await Promise.all(cursors.map((cursor) => cursor.observeChangesAsync({ added: heard, changed: heard, removed: heard })))
  open = true
  return { stop: () => handles.forEach((handle) => handle.stop()) }
}

/**
 * Calls onChange when something a person's right to a slate rests on changes: the slate's sharing, their teams, and, in a
 * project, the project, its grants and the person's claims. A slate that moves is followed to the project it is in now.
 * slate: the record just read, if there is one. → { stop() }
 */
async function watchRights({ slateId, userId, slate: opened = null, slateFields = null }, onChange) {
  let ended = false
  let project = null // the watch on the project the slate is in
  let place = ''
  let following = Promise.resolve()
  // → whether it had moved
  const follow = (given = null) => {
    following = following.catch(() => {}).then(async () => {
      const slate = given ?? await findSlate({ slateId })
      const driveId = slate?.projectId ? (await projectAccess.driveOf(slate.projectId))?._id : null
      const at = driveId ? `${slate.projectId} ${driveId}` : ''
      if (ended || at === place) return false
      const next = driveId ? await watchAll([
        Projects.find({ _id: { $in: [...new Set([slate.projectId, driveId])] } }, { fields: { ownerId: 1, orgId: 1, rootId: 1, lastTerm: 1, sharingRevision: 1 } }),
        ProjectAccess.find({ projectId: driveId }, { fields: { kind: 1, role: 1, userId: 1, orgId: 1, accessKey: 1 } }), // bounded: a project's grants (projects/core.mjs grantsPerDrive)
        ...(userId ? [Permissions.find({ userId }, { fields: { claimId: 1, orgId: 1 } })] : []), // bounded: one person's claims
      ], heard) : null
      project?.stop()
      project = next
      place = at
      if (ended) project?.stop()
      return true
    })
    return following
  }
  // (asked at once, and again once a slate that moved is watched where it is now)
  const heard = () => {
    onChange()
    follow().then((moved) => { if (moved) onChange() }, () => {})
  }
  const handles = [
    await slateSharing(slateId, heard),
    await watchAll([
      ...(slateFields ? [Slates.find({ _id: slateId }, { fields: slateFields })] : []),
      ...(userId ? [Meteor.users.find({ _id: userId }, { fields: { orgId: 1, teams: 1 } })] : []),
    ], heard),
  ]
  await follow(opened)
  return { stop: () => { ended = true; handles.forEach((handle) => handle.stop()); project?.stop() } }
}

/** Call from a publication that has just let sub read slate (the record findSlate answers). */
// architectureLink: the publication let a Living architecture slate's link in (canReadSlate's option).
export async function keepSlateReadable(sub, slate, { architectureLink = false } = {}) {
  if (!slate?._id) return
  // the owner always reads their own slate (until it is deleted: the publication then has nothing)
  if (sub.userId && slate.userId === sub.userId) return
  const slateId = slate._id
  const watcher = await watchSlateAccess({
    observe: (onChange) => watchRights({ slateId, userId: sub.userId, slate }, onChange),
    nextEnd: async () => nextLinkEnd(await SlateAccess.find({ slateId, userId: null }, { fields: { guard: 1, userId: 1 } }).fetchAsync()),
    mayRead: async () => canReadSlate(sub.userId, await findSlate({ slateId }), { architectureLink }),
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
    setTimer: (fn, ms) => Meteor.setTimeout(fn, ms),
    clearTimer: (handle) => { if (handle) Meteor.clearTimeout(handle) },
  })
  // on a school's slate, also asked again by this server's regular pass, in case the notice of a change was lost
  // (regular-pass.mjs)
  const unwatch = await regularPass.add({ slate, userId: sub.userId || null }, watcher.check)
  sub.onStop(unwatch)
}

/**
 * Whether sub's person may manage this slate's sharing (sharing/link-owner.js) and, while they may, a watch on it: sub
 * stops once they may not. The page asks again then, and is sent what it may have.
 */
export async function keepSlateManaged(sub, slateId) {
  const userId = sub.userId
  if (!await linkOwnerFor(slateId, userId)) return false
  let ended = false
  sub.onStop(() => { ended = true })
  const watcher = await watchSlateAccess({
    observe: (onChange) => watchRights({ slateId, userId, slateFields: { userId: 1, projectId: 1 } }, onChange),
    nextEnd: async () => null,
    mayRead: async () => Boolean(await linkOwnerFor(slateId, userId)),
    stop: () => sub.stop(),
    onStop: (fn) => sub.onStop(fn),
  })
  const unwatch = await regularPass.add({ slate: await findSlate({ slateId }), userId }, watcher.check)
  sub.onStop(unwatch)
  // what changed while the watch was set up
  await watcher.check()
  return !ended
}
